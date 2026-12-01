"""Spam protection for the public forms: contact, risk assessment, service-brief download and
job application. No CAPTCHA, and nothing a visitor can see.

Each submission is scored from signals that real visitors do not trip: a hidden field that only
automated form-fillers complete, a signed form token the website fetches when someone starts
using a form, where the request came from, how many arrived from one network, and what the
text looks like (links, sales-pitch wording, junk keywords, unreadable names).

A submission that scores SPAM_SCORE or more is held, not delivered: it goes to `inquiries_spam`
for HOLD_DAYS days, no email is sent for it, and the form still answers "sent" so an automated
sender learns nothing. An administrator can read held submissions and release one with
"Not spam". Nothing is thrown away except an exact repeat of a submission already received
(the visitor still sees "sent") and a flood from one network (which gets a 429 answer).

Environment:
    INQUIRY_GUARD   "off" switches the scoring off (older integration tests post with
                    python-requests and no form token, which is exactly what this holds back)
"""
import base64
import hashlib
import hmac
import ipaddress
import json
import logging
import os
import re
import secrets
import time
import unicodedata
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response

logger = logging.getLogger(__name__)

SPAM_SCORE = 3                     # held at this score or above
HOLD_DAYS = 30                     # held submissions delete themselves after this
TOKEN_MIN_SECONDS = 2.0            # the website waits this long itself; scripts usually do not
TOKEN_MAX_SECONDS = 12 * 3600
BURST_WINDOW, BURST_LIMIT, BURST_FLOOD = timedelta(minutes=10), 5, 30
DAY_LIMIT = 20
DUPLICATE_WINDOW = timedelta(hours=24)
LIMITS = {'name': 200, 'email': 254, 'company': 200, 'phone': 60, 'message': 10000}
TRAP_FIELD = 'subject_line'       # the hidden form field; real visitors never fill it


def guard_enabled() -> bool:
    return os.environ.get('INQUIRY_GUARD', 'on').strip().lower() not in ('off', '0', 'false', 'no')


# ---------------------------------------------------------------- request details
def _public_ip(text: str):
    value = (text or '').strip().strip('"')
    if not value:
        return None
    if value.startswith('['):
        value = value[1:].split(']')[0]
    elif value.count(':') == 1:
        value = value.split(':')[0]
    try:
        ip = ipaddress.ip_address(value)
    except ValueError:
        return None
    return ip if ip.is_global else None


def client_ip(request: Request) -> str | None:
    """The sender's public address as the reverse proxy reports it (X-Real-IP, then the entry
    the nearest proxy added to X-Forwarded-For), or None. Used for rate limiting only."""
    ip = _public_ip(request.headers.get('x-real-ip', ''))
    if ip:
        return str(ip)
    for part in reversed(request.headers.get('x-forwarded-for', '').split(',')):
        ip = _public_ip(part)
        if ip:
            return str(ip)
    ip = _public_ip(request.client.host if request.client else '')
    return str(ip) if ip else None


_SCRIPT_UA = re.compile(
    r'python|curl|wget|httpclient|go-http|java/|okhttp|axios|node-fetch|undici|libwww|scrapy|aiohttp|httpx|'
    r'postman|insomnia|php|ruby|perl|headless|phantom|selenium|playwright|puppeteer', re.I)


def _host(value: str) -> str:
    """Host name of a URL or Host header, without scheme, port or path."""
    text = (value or '').strip().lower()
    text = text.split('://', 1)[-1].split('/', 1)[0]
    if text.startswith('['):
        return text.split(']')[0] + ']'
    return text.split(':')[0]


def _own_hosts(request: Request) -> set[str]:
    hosts = {_host(request.headers.get('host', '')), _host(request.headers.get('x-forwarded-host', ''))}
    hosts.update(_host(origin) for origin in os.environ.get('CORS_ORIGINS', '').split(','))
    hosts.discard('')
    hosts.discard('*')
    return hosts | {'www.' + host for host in hosts if not host.startswith('www.')} | {host[4:] for host in hosts if host.startswith('www.')}


# ---------------------------------------------------------------- reading the text
_EMAIL_IN_TEXT = re.compile(r'\S+@\S+')
_LINK = re.compile(
    r'(?:https?://|www\.)\S+|\b[a-z0-9][a-z0-9-]*\.(?:com|net|org|info|biz|ru|cn|xyz|top|shop|site|online|click|link|live|icu|io|co|me)\b(?:/\S*)?',
    re.I)
_MARKUP = re.compile(r'<\s*a\s[^>]*href|\[url[=\]]|\[link[=\]]|<\s*script', re.I)
_JUNK = re.compile(
    r'\b(casino|betting|gambling|viagra|cialis|porn\w*|escorts?|xxx|forex|binary options|payday loans?|'
    r'adult dating|weight loss|make money|earn money|passive income)\b', re.I)
# Things a vendor writes when selling to the company, not what a prospect writes when asking for IT help.
_PITCH_TOPICS = [re.compile(pattern, re.I) for pattern in (
    r'\bseo\b', r'\bbacklinks?\b', r'\bguest post\w*', r'\blink building\b', r'\bdomain authority\b',
    r'\b(first|1st|top) page of google\b|\bgoogle rankings?\b|\brank(ing)? (higher|first|#?1)\b',
    r'\bweb ?site (re)?design\b|\bweb design\b', r'\bdigital marketing\b|\bsocial media marketing\b',
    r'\blead generation\b|\bb2b (leads|lists?|database)\b|\bemail lists?\b', r'\bvirtual assistants?\b|\bdata entry\b',
    r'\bexplainer videos?\b', r'\btelegram\b', r'\bwhite ?label\b', r'\b(more|increase|boost) (your )?(traffic|followers|sales)\b',
)]
_PITCH_WORDING = [re.compile(pattern, re.I) for pattern in (
    r'\bwe (offer|provide|specialize|specialise)\b|\bour (company|team|agency) (offers|provides|can)\b',
    r'\bi (can|could|would like to) (help|offer|send|show)\b|\blet me (know if|show)\b',
    r'\b(send|share) you (a |an |our |the |some )?(quote|proposal|price list|pricing|samples?|portfolio|audit)\b',
    r'\baffordable\b|\bcost[- ]effective\b|\bat a (low|reasonable) (price|cost)\b|\bfree (audit|samples?|quote)\b',
    r'\b(came|stumbled) across your (web ?site|site|company)\b|\b(looking at|visited|checking|browsing) your (web ?site|site)\b',
    r'\b(are|would) you (be )?interested\b|\bif (you are|you\'re) interested\b',
)]
_DISPOSABLE = {
    'mailinator.com', 'guerrillamail.com', 'guerrillamail.net', 'sharklasers.com', '10minutemail.com', 'tempmail.com',
    'temp-mail.org', 'yopmail.com', 'trashmail.com', 'getnada.com', 'dispostable.com', 'maildrop.cc',
    'throwawaymail.com', 'fakeinbox.com', 'moakt.com', 'emailondeck.com', 'mintemail.com', 'tempail.com',
}
_VOWELS = set('aeiouy')


def _plain(text: str) -> str:
    return ''.join(c for c in unicodedata.normalize('NFD', text) if not unicodedata.combining(c))


def looks_random(word: str) -> bool:
    """A keyboard-mash or generated token such as "xJkQwPzRt" or "qwkjzxvbn"."""
    letters = [c for c in _plain(word) if c.isalpha()]
    if len(letters) < 8 or any(ord(c) > 0x024F for c in letters):
        return False
    if sum(c.lower() in _VOWELS for c in letters) / len(letters) < 0.15:
        return True
    body = letters[1:]
    flips = sum(1 for a, b in zip(body, body[1:]) if a.isupper() != b.isupper())
    return flips >= 4 and not all(c.isupper() for c in letters)


def count_links(text: str) -> int:
    return len(_LINK.findall(_EMAIL_IN_TEXT.sub(' ', text or '')))


def non_latin_share(text: str) -> float:
    letters = [c for c in text if c.isalpha()]
    return sum(ord(c) > 0x024F for c in letters) / len(letters) if len(letters) >= 8 else 0.0


def score_content(doc: dict) -> list[tuple[int, str]]:
    """Points and reasons from what was typed. One content signal alone never reaches
    SPAM_SCORE, apart from the plainly automated ones (link in the name, many links, markup)."""
    found: list[tuple[int, str]] = []
    name, company, phone = doc.get('name', ''), doc.get('company', ''), doc.get('phone', '')
    message, email = doc.get('message', ''), doc.get('email', '').lower()
    application = doc.get('type') == 'application'      # cover letters carry links and marketing words
    if count_links(name) or 'http' in name.lower():
        found.append((3, 'link in the name'))
    if re.search(r'https?://|www\.', f'{company} {phone}', re.I):
        found.append((2, 'link in the company or phone field'))
    if _MARKUP.search(message) or _MARKUP.search(name):
        found.append((3, 'HTML or forum markup'))
    if not application and count_links(message) >= 3:
        found.append((3, 'three or more links'))
    text = f'{name} {company} {message}'
    if _JUNK.search(text):
        found.append((2, 'junk keywords'))
    if not application:
        topics = sum(bool(pattern.search(text)) for pattern in _PITCH_TOPICS)
        if topics:
            found.append((4 if topics >= 2 else 2, 'sells marketing or web services'))
        wording = sum(bool(pattern.search(message)) for pattern in _PITCH_WORDING)
        if wording:
            found.append((2 if wording >= 2 else 1, 'sales-pitch wording'))
    if non_latin_share(f'{name} {message}') >= 0.4:              # held only when it also carries a link
        found.append((3, 'text not in a Latin script, with a link') if count_links(message) else (2, 'text not in a Latin script'))
    if any(looks_random(word) for word in name.split()):
        found.append((2, 'unreadable name'))
    if message and ' ' not in message.strip() and looks_random(message.strip()):
        found.append((2, 'unreadable message'))
    repeated = [value.strip().lower() for value in (name, company, message) if len(value.strip()) >= 6]
    if len(repeated) != len(set(repeated)):
        found.append((2, 'same text in several fields'))
    domain = email.rsplit('@', 1)[-1] if '@' in email else ''
    if domain in _DISPOSABLE:
        found.append((2, 'throwaway email address'))
    elif not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+', email):
        found.append((1, 'odd email address'))
    return found


@dataclass
class Verdict:
    score: int = 0
    reasons: list[str] = field(default_factory=list)
    duplicate_of: str = ''
    content_hash: str = ''

    @property
    def spam(self) -> bool:
        return self.score >= SPAM_SCORE

    def add(self, points: int, reason: str):
        self.score += points
        self.reasons.append(reason)


def _now() -> datetime:
    return datetime.now(timezone.utc)


class InquiryGuard:
    def __init__(self, db, secret: str):
        self.db = db
        self._key = hmac.new(secret.encode(), b'inquiry-guard', hashlib.sha256).digest()

    async def initialize(self):
        await self.db.inquiries_spam.create_index('expires_at', expireAfterSeconds=0)
        await self.db.inquiries_spam.create_index('id')
        await self.db.inquiry_attempts.create_index('expires_at', expireAfterSeconds=0)
        await self.db.inquiry_attempts.create_index([('key', 1), ('at', -1)])
        await self.db.inquiry_blocklist.create_index('email', unique=True)
        await self.db.inquiries.create_index('content_hash', sparse=True)

    # ---- form token: proves the form was opened on the website a moment before it was sent
    def _sign(self, payload: str) -> str:
        return hmac.new(self._key, payload.encode(), hashlib.sha256).hexdigest()[:32]

    def issue_token(self, at: float | None = None) -> str:
        payload = f'{int((at if at is not None else time.time()) * 1000)}.{secrets.token_hex(6)}'
        return base64.urlsafe_b64encode(f'{payload}.{self._sign(payload)}'.encode()).decode().rstrip('=')

    def token_age(self, token: str) -> float | None:
        """Seconds since the token was issued, or None when it is not one of ours."""
        try:
            raw = base64.urlsafe_b64decode(token + '=' * (-len(token) % 4)).decode()
            issued, nonce, signature = raw.split('.')
            if not hmac.compare_digest(signature, self._sign(f'{issued}.{nonce}')):
                return None
            return time.time() - int(issued) / 1000
        except Exception:
            return None

    # ---- screening
    def check_lengths(self, doc: dict):
        for key, limit in LIMITS.items():
            if len(doc.get(key) or '') > limit:
                raise HTTPException(status_code=400, detail=f'The {key} is too long. Please shorten it and try again.')
        if len(json.dumps(doc.get('details') or {}, default=str)) > 20000:
            raise HTTPException(status_code=400, detail='The form is too long. Please shorten it and try again.')

    def content_hash(self, doc: dict, extra: str = '') -> str:
        parts = [doc.get('type', ''), doc.get('email', '').strip().lower(), ' '.join((doc.get('message') or '').split()).lower(),
                 json.dumps(doc.get('details') or {}, sort_keys=True, default=str), extra]
        return hashlib.sha256('\n'.join(parts).encode()).hexdigest()[:40]

    async def screen(self, request: Request, doc: dict, token: str = '', trap: str = '', extra: str = '') -> Verdict:
        """Score one submission. Raises 400 for over-long fields and 429 for a flood."""
        self.check_lengths(doc)
        verdict = Verdict(content_hash=self.content_hash(doc, extra))
        if not guard_enabled():
            return verdict
        now = _now()

        ip = client_ip(request)
        if ip:                                              # only a keyed hash is kept, for one day
            key = hmac.new(self._key, ip.encode(), hashlib.sha256).hexdigest()[:32]
            burst = await self.db.inquiry_attempts.count_documents({'key': key, 'at': {'$gte': now - BURST_WINDOW}})
            if burst >= BURST_FLOOD:
                raise HTTPException(status_code=429, detail='Too many requests. Please try again later.')
            day = await self.db.inquiry_attempts.count_documents({'key': key, 'at': {'$gte': now - timedelta(days=1)}})
            await self.db.inquiry_attempts.insert_one({'key': key, 'at': now, 'expires_at': now + timedelta(days=1)})
            if burst >= BURST_LIMIT or day >= DAY_LIMIT:
                verdict.add(3, 'many submissions from one network')

        since = (now - DUPLICATE_WINDOW).isoformat()
        for collection in (self.db.inquiries, self.db.inquiries_spam):
            earlier = await collection.find_one({'content_hash': verdict.content_hash, 'created_at': {'$gte': since}}, {'_id': 0, 'id': 1})
            if earlier:
                verdict.duplicate_of = earlier['id']
                return verdict

        if (trap or '').strip():
            verdict.add(5, 'hidden field filled')
        if not token:                                       # not enough alone: a page opened before an update has none
            verdict.add(2, 'no form token')
        else:
            age = self.token_age(token)
            if age is None:
                verdict.add(5, 'forged form token')
            elif age < TOKEN_MIN_SECONDS:
                verdict.add(3, 'sent too fast')
            elif age > TOKEN_MAX_SECONDS:
                verdict.add(1, 'form open for a very long time')

        origin = request.headers.get('origin', '')
        origin = '' if origin == 'null' else origin
        source = _host(origin or request.headers.get('referer', ''))
        if not source:
            verdict.add(2, 'no website address on the request')
        elif source not in _own_hosts(request):
            verdict.add(5, 'sent from another website')
        user_agent = request.headers.get('user-agent', '')
        if not user_agent or _SCRIPT_UA.search(user_agent):
            verdict.add(3, 'automated client')

        email = doc.get('email', '').strip().lower()
        if email and await self.db.inquiry_blocklist.find_one({'email': email}):
            verdict.add(5, 'sender marked as spam before')
        for points, reason in score_content(doc):
            verdict.add(points, reason)
        return verdict

    async def hold(self, doc: dict, verdict: Verdict, by: str = 'filter') -> dict:
        """Keep a submission apart from the inbox. It deletes itself after HOLD_DAYS."""
        now = _now()
        held = {**doc, 'content_hash': doc.get('content_hash') or verdict.content_hash,
                'spam': {'score': verdict.score, 'reasons': verdict.reasons, 'held_at': now.isoformat(), 'by': by},
                'expires_at': now + timedelta(days=HOLD_DAYS)}
        held.pop('_id', None)
        await self.db.inquiries_spam.insert_one(held)
        logger.info('Submission held as spam (score %s): %s', verdict.score, ', '.join(verdict.reasons))
        return held

    async def list_held(self, kind: str | None = None) -> list[dict]:
        query = {'type': 'application'} if kind == 'applications' else {'type': {'$ne': 'application'}} if kind == 'inquiries' else {}
        return await self.db.inquiries_spam.find(query, {'_id': 0, 'expires_at': 0, 'content_hash': 0}).sort('created_at', -1).to_list(1000)

    async def delete_held(self, item_id: str) -> int:
        return (await self.db.inquiries_spam.delete_one({'id': item_id})).deleted_count

    # ---- routes
    def create_router(self, admin_dependency, notify=None) -> APIRouter:
        router = APIRouter(prefix='/api/inquiries', tags=['inquiries'])

        @router.get('/form-token')
        async def form_token(response: Response):
            response.headers['Cache-Control'] = 'no-store'
            return {'token': self.issue_token(), 'wait_ms': int(TOKEN_MIN_SECONDS * 1000)}

        @router.post('/{item_id}/spam')
        async def mark_spam(item_id: str, admin=Depends(admin_dependency)):
            """Move a delivered submission out of the inbox and remember its sender."""
            doc = await self.db.inquiries.find_one({'id': item_id}, {'_id': 0})
            if not doc:
                raise HTTPException(status_code=404, detail='Submission not found')
            await self.hold(doc, Verdict(score=SPAM_SCORE, reasons=['marked as spam by an administrator'], content_hash=doc.get('content_hash', '')), by='admin')
            await self.db.inquiries.delete_one({'id': item_id})
            email = (doc.get('email') or '').strip().lower()
            if email:
                await self.db.inquiry_blocklist.update_one({'email': email}, {'$set': {'email': email, 'added_at': _now().isoformat()}}, upsert=True)
            return {'moved': True}

        @router.post('/{item_id}/not-spam')
        async def not_spam(item_id: str, admin=Depends(admin_dependency)):
            """Release a held submission into the inbox and send the usual notification."""
            doc = await self.db.inquiries_spam.find_one({'id': item_id}, {'_id': 0})
            if not doc:
                raise HTTPException(status_code=404, detail='Submission not found')
            released = {key: value for key, value in doc.items() if key not in ('spam', 'expires_at')}
            released['released_at'] = _now().isoformat()
            await self.db.inquiries.insert_one(dict(released))
            await self.db.inquiries_spam.delete_one({'id': item_id})
            email = (doc.get('email') or '').strip().lower()
            if email:
                await self.db.inquiry_blocklist.delete_one({'email': email})
            if notify is not None and released.get('type') != 'application':
                try:
                    await notify(dict(released))
                except Exception as error:               # the submission is already in the inbox
                    logger.error('Notification for a released submission failed: %s', type(error).__name__)
            return {'released': True}

        return router
