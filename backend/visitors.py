"""Company-level visitor identification for the admin "Visitors" page.

When this is switched on, the first page view of a visit triggers one lookup of the visitor's
network address with an IP data provider (IPinfo). The answer says which organization or
internet provider operates that network, and the country. That answer is saved with the visit.
The address itself is never written to the database or to the logs.

It identifies networks, never people. Home, mobile and most small-office connections resolve
to their internet provider, so only organizations that run their own network appear by name.

Off by default. It needs IPINFO_TOKEN in the environment and an administrator who confirms
that the privacy notice is live. Browsers sending Do Not Track or Global Privacy Control never
reach this code (the page-view endpoint drops them first).

Environment:
    IPINFO_TOKEN            required; a free IPinfo Lite token is enough
    IPINFO_ENDPOINT         optional; default https://api.ipinfo.io/lite/{ip}
    VISITOR_IP_HEADER       optional; the one request header that carries the visitor address
                            (for example cf-connecting-ip behind Cloudflare)
    VISITOR_RETENTION_DAYS  optional; default 90
"""
import hashlib
import ipaddress
import logging
import os
import re
import time
import uuid
from collections import Counter
from datetime import datetime, timedelta, timezone

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field

logger = logging.getLogger(__name__)

SETTINGS_KEY = 'visitor_identification'
SESSION_GAP = timedelta(minutes=30)      # a new visit starts after this much inactivity
MAX_PAGES = 40                           # pages listed per visit; the counter keeps going
MAX_EXCLUDED = 50
REPORT_LIMIT = 20000                     # visits read for one report
CACHE_TTL = 6 * 3600                     # seconds a lookup answer is reused (memory only)
CACHE_MAX = 5000
DEFAULT_ENDPOINT = 'https://api.ipinfo.io/lite/{ip}'
NAMED_TYPES = ('organization', 'education', 'government')   # shown as "likely companies"


def retention_days() -> int:
    try:
        return max(1, min(730, int(os.environ.get('VISITOR_RETENTION_DAYS', '90'))))
    except ValueError:
        return 90


# ---------------------------------------------------------------- visitor address
def _public_ip(text: str):
    """Parse one address; only globally routable addresses count."""
    value = (text or '').strip().strip('"')
    if not value:
        return None
    if value.startswith('['):                                   # [2001:db8::1]:443
        value = value[1:].split(']')[0]
    elif value.count(':') == 1:                                 # 203.0.113.9:443
        value = value.split(':')[0]
    try:
        ip = ipaddress.ip_address(value)
    except ValueError:
        return None
    if getattr(ip, 'ipv4_mapped', None):
        ip = ip.ipv4_mapped
    return ip if ip.is_global else None


def client_ip(request: Request) -> str | None:
    """The visitor's public address as the reverse proxy reports it, or None.

    X-Real-IP is used first, then the right-most public entry of X-Forwarded-For (the entry the
    nearest proxy added; entries to its left can be typed in by the client). Set
    VISITOR_IP_HEADER when a CDN sits in front and supplies its own header.
    """
    named = os.environ.get('VISITOR_IP_HEADER', '').strip().lower()
    if named:
        for part in reversed(request.headers.get(named, '').split(',')):
            ip = _public_ip(part)
            if ip:
                return str(ip)
        return None
    ip = _public_ip(request.headers.get('x-real-ip', ''))
    if ip:
        return str(ip)
    for part in reversed(request.headers.get('x-forwarded-for', '').split(',')):
        ip = _public_ip(part)
        if ip:
            return str(ip)
    ip = _public_ip(request.client.host if request.client else '')
    return str(ip) if ip else None


def parse_networks(values) -> list[str]:
    """Validate a list of addresses or CIDR ranges and return them in canonical form."""
    seen, out = set(), []
    for raw in values or []:
        text = str(raw).strip()
        if not text:
            continue
        try:
            net = ipaddress.ip_network(text, strict=False)
        except ValueError:
            raise ValueError(f'"{text}" is not an IP address or range (example: 203.0.113.7 or 203.0.113.0/24)')
        if str(net) not in seen:
            seen.add(str(net))
            out.append(str(net))
    if len(out) > MAX_EXCLUDED:
        raise ValueError(f'At most {MAX_EXCLUDED} addresses or ranges')
    return out


def is_excluded(ip: str, networks) -> bool:
    address = ipaddress.ip_address(ip)
    for text in networks or []:
        try:
            net = ipaddress.ip_network(text, strict=False)
        except ValueError:
            continue
        if net.version == address.version and address in net:
            return True
    return False


# ---------------------------------------------------------------- automated traffic
_BOT_UA = re.compile(
    r'bot|crawl|spider|slurp|headless|lighthouse|pagespeed|gtmetrix|pingdom|uptime|monitor|scan|preview|'
    r'python|curl|wget|httpclient|go-http|java/|okhttp|axios|node-fetch|phantom|selenium|playwright|puppeteer',
    re.I)


def is_automated(user_agent: str) -> bool:
    return not user_agent or bool(_BOT_UA.search(user_agent))


# ---------------------------------------------------------------- network classification
# The free IPinfo Lite answer has no "type" field, so the type is estimated from the network
# name. Paid IPinfo plans return a type, which is used instead when present.
_ISP_DOMAINS = {
    'comcast.com', 'comcast.net', 'xfinity.com', 'verizon.com', 'verizon.net', 'verizonbusiness.com',
    'att.com', 'att.net', 'charter.com', 'spectrum.com', 'spectrum.net', 't-mobile.com', 'sprint.com',
    'cox.com', 'cox.net', 'alticeusa.com', 'optimum.com', 'optimum.net', 'cablevision.com', 'frontier.com',
    'lumen.com', 'centurylink.com', 'level3.com', 'cogentco.com', 'zayo.com', 'gtt.net', 'he.net',
    'windstream.com', 'windstream.net', 'rcn.com', 'astound.com', 'mediacomcable.com', 'suddenlink.com',
    'starlink.com', 'spacex.com', 'starry.com', 'sonic.com', 'earthlink.net', 'tds.net', 'uscellular.com',
    'consolidated.com', 'googlefiber.net', 'crowncastle.com', 'lightpath.net', 'pilotfiber.com',
    'airtel.com', 'airtel.in', 'jio.com', 'ril.com', 'vodafone.com', 'vodafoneidea.com', 'myvi.in',
    'bsnl.co.in', 'tatacommunications.com', 'tataplay.com', 'hathway.com', 'actcorp.in', 'excitel.com',
    'rogers.com', 'telus.com', 'bell.ca', 'shaw.ca', 'videotron.com', 'bt.com', 'virginmedia.com',
    'sky.com', 'talktalk.co.uk', 'orange.com', 'telefonica.com', 'telstra.com.au', 'optus.com.au',
    'singtel.com', 'pldt.com', 'globe.com.ph', 'ptcl.net.pk', 'etisalat.ae', 'ntt.com', 'kddi.com',
}
_ISP_WORDS = re.compile(
    r'\b(telecom\w*|telekom|telco|telefon\w*|telephone|teleservices|communications?|broadband|cable\w*|wireless|mobile|'
    r'cellular|internet|fib(?:er|re)\w*|dsl|isp|networks?|comcast|xfinity|verizon|charter|spectrum|t-mobile|'
    r'optimum|altice|frontier|centurylink|lumen|cogent|zayo|windstream|mediacom|suddenlink|starlink|'
    r'earthlink|airtel|jio|vodafone|bsnl|hathway|rogers|telus|videotron|telstra|optus|singtel)\b', re.I)
_HOSTING_WORDS = re.compile(
    r'\b(hosting|hosted|host|cloud\w*|data ?cent(?:er|re)s?|servers?|vps|colo(?:cation)?|cdn\w*|vpn|proxy|'
    r'amazon|aws|google|microsoft|azure|digitalocean|linode|akamai|ovh|hetzner|vultr|choopa|constant company|oracle|'
    r'fastly|leaseweb|m247|datacamp|contabo|scaleway|alibaba|tencent|softlayer|rackspace|equinix|zscaler|'
    r'netskope|opendns|nordvpn|mullvad|proton|packethub|ionos|godaddy|namecheap|hostinger|bluehost|internap|'
    r'psychz|quadranet|colocrossing|servermania|hivelocity|tzulo|performive)\b', re.I)
_EDUCATION_WORDS = re.compile(r'\b(universit\w*|college|school\w*|academy|polytechnic|institute of technology|board of education)\b', re.I)
_GOVERNMENT_WORDS = re.compile(r'\b(government|city of|county of|state of|department of|ministry|municipal\w*|federal)\b', re.I)
_PROVIDER_TYPES = {'isp': 'isp', 'hosting': 'hosting', 'business': 'organization', 'education': 'education', 'government': 'government'}


def classify(name: str, domain: str = '', provider_type: str = '') -> str:
    """organization | isp | hosting | education | government | unknown"""
    if provider_type and provider_type.lower() in _PROVIDER_TYPES:
        return _PROVIDER_TYPES[provider_type.lower()]
    name, domain = (name or '').strip(), (domain or '').strip().lower()
    if not name and not domain:
        return 'unknown'
    if _EDUCATION_WORDS.search(name) or re.search(r'\.(edu|ac)(\.[a-z]{2})?$', domain):
        return 'education'
    if _GOVERNMENT_WORDS.search(name) or re.search(r'\.(gov|mil)(\.[a-z]{2})?$', domain):
        return 'government'
    if domain in _ISP_DOMAINS:
        return 'isp'
    if _HOSTING_WORDS.search(name):
        return 'hosting'
    if _ISP_WORDS.search(name):
        return 'isp'
    return 'organization'


# ---------------------------------------------------------------- where the visit came from
_AI_HOSTS = ('chatgpt.com', 'chat.openai.com', 'openai.com', 'perplexity.ai', 'gemini.google.com',
             'bard.google.com', 'copilot.microsoft.com', 'claude.ai', 'you.com', 'phind.com', 'meta.ai',
             'grok.com', 'x.ai', 'deepseek.com', 'chat.mistral.ai', 'poe.com')
_AI_NAMES = re.compile(r'chatgpt|openai|perplexity|gemini|copilot|claude|anthropic|grok|deepseek|mistral', re.I)
_SEARCH_HOSTS = ('bing.com', 'duckduckgo.com', 'ecosia.org', 'search.brave.com', 'baidu.com', 'startpage.com',
                 'kagi.com', 'qwant.com')
_SEARCH_PATTERN = re.compile(r'(^|\.)(google|yahoo|yandex)\.[a-z.]{2,6}$')
_SOCIAL_HOSTS = ('linkedin.com', 'lnkd.in', 'facebook.com', 'fb.com', 'instagram.com', 'x.com', 'twitter.com',
                 't.co', 'youtube.com', 'youtu.be', 'reddit.com', 'threads.net', 'threads.com', 'pinterest.com',
                 'tiktok.com', 'whatsapp.com')


def _host_in(host: str, names) -> bool:
    return any(host == name or host.endswith('.' + name) for name in names)


def classify_source(referrer: str = '', utm_source: str = '', own_host: str = '') -> tuple[str, str]:
    """(source, detail) with source in ai | search | social | referral | campaign | direct."""
    tag = (utm_source or '').strip().lower()
    if tag:
        return ('ai' if _AI_NAMES.search(tag) else 'campaign', tag)
    host = (referrer or '').strip().lower().removeprefix('www.')
    own = (own_host or '').split(':')[0].lower().removeprefix('www.')
    if not host or host == own:
        return ('direct', '')
    if _host_in(host, _AI_HOSTS):
        return ('ai', host)
    if _host_in(host, _SEARCH_HOSTS) or _SEARCH_PATTERN.search(host):
        return ('search', host)
    if _host_in(host, _SOCIAL_HOSTS):
        return ('social', host)
    return ('referral', host)


# ---------------------------------------------------------------- lookup provider
def lookup_configured() -> bool:
    return bool(os.environ.get('IPINFO_TOKEN', '').strip())


async def ipinfo_lookup(ip: str) -> dict:
    """One request to IPinfo. Raises on failure; the caller reports it without the address."""
    endpoint = os.environ.get('IPINFO_ENDPOINT', '').strip() or DEFAULT_ENDPOINT
    token = os.environ.get('IPINFO_TOKEN', '').strip()
    async with httpx.AsyncClient(timeout=4.0) as client:
        response = await client.get(endpoint.format(ip=ip), headers={'Authorization': f'Bearer {token}', 'Accept': 'application/json'})
    response.raise_for_status()
    return response.json()


def _text(value, limit=120) -> str:
    return str(value).strip()[:limit] if isinstance(value, (str, int)) else ''


def normalize(data: dict) -> dict | None:
    """Reduce a provider answer to the fields that are stored. None for unroutable addresses.

    Reads the IPinfo Lite shape (as_name, as_domain, country) and, when a paid plan is used, the
    nested shapes (as / company / geo objects), so an upgrade needs no code change.
    """
    if not isinstance(data, dict) or data.get('bogon'):
        return None
    def obj(key):
        return data.get(key) if isinstance(data.get(key), dict) else {}
    network, company, geo = obj('as') or obj('asn'), obj('company'), obj('geo')
    org = _text(data.get('org'))                                     # legacy shape: "AS7922 Comcast Cable"
    org_asn, _, org_name = org.partition(' ') if re.match(r'AS\d+ ', org) else ('', '', org)
    name = _text(company.get('name')) or _text(data.get('as_name')) or _text(network.get('name')) or org_name
    domain = (_text(company.get('domain')) or _text(data.get('as_domain')) or _text(network.get('domain'))).lower()
    asn = _text(data.get('asn'), 20) or _text(network.get('asn'), 20) or org_asn
    country_code = _text(data.get('country_code'), 2) or _text(geo.get('country_code'), 2)
    country = _text(data.get('country'), 60) or _text(geo.get('country'), 60)
    if len(country) == 2 and not country_code:                      # legacy shape puts the code in "country"
        country_code, country = country, ''
    return {
        'org_name': name, 'org_domain': domain, 'asn': asn,
        'network_type': classify(name, domain, _text(company.get('type')) or _text(network.get('type'))),
        'country': country, 'country_code': country_code.upper(),
        'region': _text(geo.get('region'), 60) or _text(data.get('region'), 60),
        'city': _text(geo.get('city'), 60) or _text(data.get('city'), 60),
    }


_UNKNOWN = {'org_name': '', 'org_domain': '', 'asn': '', 'network_type': 'unknown',
            'country': '', 'country_code': '', 'region': '', 'city': ''}


# ---------------------------------------------------------------- API models
class VisitorSettingsInput(BaseModel):
    enabled: bool | None = None
    excluded_networks: list[str] | None = Field(default=None, max_length=MAX_EXCLUDED * 2)
    privacy_notice_live: bool = False


def _iso(value) -> str | None:
    if not isinstance(value, datetime):
        return None
    if value.tzinfo is None:                                         # MongoDB returns naive UTC datetimes
        value = value.replace(tzinfo=timezone.utc)
    return value.isoformat()


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


class VisitorIdentification:
    """Records which network each visit came from, and serves the admin reports."""

    def __init__(self, db, lookup=None, configured=None):
        self.db = db
        self._lookup = lookup or ipinfo_lookup
        self._configured = configured or lookup_configured
        self._settings = None
        self._settings_at = 0.0
        self._cache: dict[str, tuple[float, dict | None]] = {}
        self._salt = os.urandom(16)
        self.last_error = ''

    # ---- setup
    async def initialize(self):
        visits = self.db.company_visits
        await visits.create_index('expires_at', expireAfterSeconds=0)
        await visits.create_index([('visitor_id', 1), ('last_seen_at', -1)])
        await visits.create_index([('started_at', -1)])
        await visits.create_index([('org_key', 1), ('started_at', -1)])

    @property
    def configured(self) -> bool:
        return bool(self._configured())

    async def settings(self, fresh: bool = False) -> dict:
        if fresh or self._settings is None or time.monotonic() - self._settings_at > 30:
            doc = await self.db.settings.find_one({'key': SETTINGS_KEY}, {'_id': 0}) or {}
            self._settings = {'enabled': bool(doc.get('enabled')), 'excluded_networks': list(doc.get('excluded_networks') or []),
                              'enabled_at': doc.get('enabled_at'), 'enabled_by': doc.get('enabled_by', '')}
            self._settings_at = time.monotonic()
        return self._settings

    # ---- recording
    def capture(self, request: Request, body) -> dict:
        """Take what is needed from the request now; record() runs after the response is sent."""
        return {'ip': client_ip(request), 'user_agent': request.headers.get('user-agent', ''),
                'host': request.headers.get('host', ''), 'visitor_id': str(body.visitor_id), 'path': body.path,
                'referrer': getattr(body, 'referrer', ''), 'utm_source': getattr(body, 'utm_source', '')}

    async def record(self, hit: dict) -> str:
        """Add one page view to a visit. Returns what happened; never raises."""
        try:
            return await self._record(**hit)
        except Exception as error:                                   # reported without the visitor address
            logger.warning('Visitor identification failed: %s', type(error).__name__)
            return 'error'

    async def _record(self, ip, user_agent, visitor_id, path, host='', referrer='', utm_source='') -> str:
        settings = await self.settings()
        if not settings['enabled'] or not self.configured:
            return 'off'
        if is_automated(user_agent):
            return 'automated'
        if not ip:
            return 'no-public-address'
        if is_excluded(ip, settings['excluded_networks']):
            return 'excluded'
        now = datetime.now(timezone.utc)
        visits = self.db.company_visits
        current = await visits.find_one({'visitor_id': visitor_id, 'last_seen_at': {'$gte': now - SESSION_GAP}}, sort=[('last_seen_at', -1)])
        if current:
            update = {'$set': {'last_seen_at': now}, '$inc': {'page_count': 1}}
            if current.get('page_count', 0) < MAX_PAGES:
                update['$push'] = {'pages': {'path': path, 'at': now}}
            await visits.update_one({'_id': current['_id']}, update)
            return 'continued'
        info = await self._identify(ip)
        if info is None:
            return 'unroutable'
        source, detail = classify_source(referrer, utm_source, host)
        await visits.insert_one({
            'id': str(uuid.uuid4()), 'visitor_id': visitor_id,
            'started_at': now, 'last_seen_at': now, 'expires_at': now + timedelta(days=retention_days()),
            'org_key': info['org_domain'] or info['org_name'].lower() or 'unknown', **info,
            'source': source, 'source_detail': detail,
            'entry_path': path, 'pages': [{'path': path, 'at': now}], 'page_count': 1,
        })
        return 'started'

    async def _identify(self, ip: str) -> dict | None:
        """Network details for an address. Answers are reused from memory under a salted hash,
        so the address itself is kept nowhere after the request."""
        key = hashlib.sha256(self._salt + ip.encode()).hexdigest()
        cached = self._cache.get(key)
        if cached and cached[0] > time.monotonic():
            return cached[1]
        try:
            info = normalize(await self._lookup(ip))
            self.last_error = ''
        except httpx.HTTPStatusError as error:
            code = error.response.status_code
            self.last_error = ('The lookup service rejected the token (check IPINFO_TOKEN).' if code in (401, 403)
                               else f'The lookup service answered with status {code}.')
            logger.warning('Visitor lookup failed with status %s', code)
            return dict(_UNKNOWN)
        except Exception as error:
            self.last_error = 'The lookup service could not be reached.'
            logger.warning('Visitor lookup failed: %s', type(error).__name__)
            return dict(_UNKNOWN)
        if len(self._cache) >= CACHE_MAX:
            self._cache.clear()
        self._cache[key] = (time.monotonic() + CACHE_TTL, info)
        return info

    # ---- reports
    async def _visits(self, days: int, key: str | None = None, limit: int = REPORT_LIMIT) -> list[dict]:
        start = datetime.now(timezone.utc) - timedelta(days=days)
        query = {'started_at': {'$gte': start}}
        if key:
            query['org_key'] = key
        return await self.db.company_visits.find(query, {'_id': 0}).sort('started_at', -1).limit(limit).to_list(limit)

    async def companies(self, days: int, show: str = 'likely') -> dict:
        docs = await self._visits(days)
        by_type = Counter(doc.get('network_type', 'unknown') for doc in docs)
        groups: dict[str, dict] = {}
        for doc in docs:
            group = groups.setdefault(doc.get('org_key') or 'unknown', {
                'key': doc.get('org_key') or 'unknown', 'name': doc.get('org_name') or 'Unknown network',
                'domain': doc.get('org_domain', ''), 'network_type': doc.get('network_type', 'unknown'),
                'visits': 0, 'page_views': 0, '_visitors': set(), '_countries': Counter(), '_pages': Counter(),
                '_sources': Counter(), 'first_seen': doc['started_at'], 'last_seen': doc['last_seen_at']})
            group['visits'] += 1
            group['page_views'] += doc.get('page_count', 0)
            group['_visitors'].add(doc.get('visitor_id'))
            if doc.get('country') or doc.get('country_code'):
                group['_countries'][doc.get('country') or doc.get('country_code')] += 1
            group['_pages'].update(page.get('path', '') for page in doc.get('pages', []))
            group['_sources'][doc.get('source', 'direct')] += 1
            group['first_seen'] = min(_aware(group['first_seen']), _aware(doc['started_at']))
            group['last_seen'] = max(_aware(group['last_seen']), _aware(doc['last_seen_at']))
        rows = []
        for group in groups.values():
            if show != 'all' and group['network_type'] not in NAMED_TYPES:
                continue
            rows.append({
                'key': group['key'], 'name': group['name'], 'domain': group['domain'], 'network_type': group['network_type'],
                'visits': group['visits'], 'visitors': len(group['_visitors']), 'page_views': group['page_views'],
                'countries': [name for name, _ in group['_countries'].most_common(3)],
                'top_pages': [{'path': path, 'views': views} for path, views in group['_pages'].most_common(5)],
                'sources': dict(group['_sources']),
                'first_seen': _iso(group['first_seen']), 'last_seen': _iso(group['last_seen']),
            })
        rows.sort(key=lambda row: row['last_seen'], reverse=True)
        named_keys = {key for key, group in groups.items() if group['network_type'] in NAMED_TYPES}
        return {
            'days': days, 'show': show, 'truncated': len(docs) >= REPORT_LIMIT,
            'summary': {'visits': len(docs), 'named_visits': sum(by_type[t] for t in NAMED_TYPES), 'named_organizations': len(named_keys),
                        'isp_visits': by_type['isp'], 'hosting_visits': by_type['hosting'], 'unknown_visits': by_type['unknown']},
            'companies': rows,
        }

    async def visits(self, days: int, key: str | None = None, limit: int = 100) -> list[dict]:
        return [{
            'id': doc.get('id'), 'started_at': _iso(doc.get('started_at')), 'last_seen_at': _iso(doc.get('last_seen_at')),
            'key': doc.get('org_key') or 'unknown', 'name': doc.get('org_name') or 'Unknown network', 'domain': doc.get('org_domain', ''),
            'network_type': doc.get('network_type', 'unknown'),
            'country': doc.get('country', ''), 'country_code': doc.get('country_code', ''),
            'region': doc.get('region', ''), 'city': doc.get('city', ''),
            'source': doc.get('source', 'direct'), 'source_detail': doc.get('source_detail', ''),
            'entry_path': doc.get('entry_path', ''), 'page_count': doc.get('page_count', 0),
            'pages': [{'path': page.get('path', ''), 'at': _iso(page.get('at'))} for page in doc.get('pages', [])],
        } for doc in await self._visits(days, key, limit)]

    # ---- admin API
    def create_router(self, admin_dependency) -> APIRouter:
        router = APIRouter(prefix='/api/visitors', tags=['visitors'])

        def check_days(days: int):
            if days not in (7, 30, 90):
                raise HTTPException(status_code=422, detail='Choose 7, 30, or 90 days')

        async def status_payload(request: Request) -> dict:
            settings = await self.settings(fresh=True)
            ip = client_ip(request)
            return {
                'enabled': settings['enabled'], 'configured': self.configured, 'provider': 'IPinfo',
                'retention_days': retention_days(), 'excluded_networks': settings['excluded_networks'],
                'enabled_at': _iso(settings['enabled_at']), 'enabled_by': settings['enabled_by'],
                'server_sees_public_address': ip is not None,
                'your_network_excluded': bool(ip) and is_excluded(ip, settings['excluded_networks']),
                'stored_visits': await self.db.company_visits.count_documents({}),
                'last_error': self.last_error,
            }

        @router.get('/status')
        async def status(request: Request, admin=Depends(admin_dependency)):
            return await status_payload(request)

        @router.put('/settings')
        async def update_settings(body: VisitorSettingsInput, request: Request, admin=Depends(admin_dependency)):
            current = await self.settings(fresh=True)
            changes: dict = {'updated_at': datetime.now(timezone.utc)}
            if body.excluded_networks is not None:
                try:
                    changes['excluded_networks'] = parse_networks(body.excluded_networks)
                except ValueError as error:
                    raise HTTPException(status_code=422, detail=str(error))
            if body.enabled is True and not current['enabled']:
                if not self.configured:
                    raise HTTPException(status_code=409, detail='The lookup service is not set up yet. Add IPINFO_TOKEN on the server first.')
                if not body.privacy_notice_live:
                    raise HTTPException(status_code=422, detail='Confirm that the privacy notice describing this is live on the website.')
                changes.update(enabled=True, enabled_at=datetime.now(timezone.utc), enabled_by=admin.get('email', ''))
            elif body.enabled is False:
                changes['enabled'] = False
            await self.db.settings.update_one({'key': SETTINGS_KEY}, {'$set': changes, '$setOnInsert': {'key': SETTINGS_KEY}}, upsert=True)
            return await status_payload(request)

        @router.post('/exclude-current')
        async def exclude_current(request: Request, admin=Depends(admin_dependency)):
            """Stop counting visits from the network the administrator is on right now."""
            ip = client_ip(request)
            if not ip:
                raise HTTPException(status_code=409, detail='The server cannot see your network address, so it cannot be excluded from here.')
            address = ipaddress.ip_address(ip)
            network = str(ipaddress.ip_network(f'{ip}/64', strict=False)) if address.version == 6 else f'{ip}/32'
            current = await self.settings(fresh=True)
            try:
                networks = parse_networks([*current['excluded_networks'], network])
            except ValueError as error:
                raise HTTPException(status_code=422, detail=str(error))
            await self.db.settings.update_one({'key': SETTINGS_KEY}, {'$set': {'excluded_networks': networks, 'updated_at': datetime.now(timezone.utc)},
                                                                         '$setOnInsert': {'key': SETTINGS_KEY}}, upsert=True)
            return {**await status_payload(request), 'added': network}

        @router.get('/companies')
        async def companies(days: int = Query(default=30), show: str = Query(default='likely', pattern='^(likely|all)$'), admin=Depends(admin_dependency)):
            check_days(days)
            return await self.companies(days, show)

        @router.get('/visits')
        async def visits(days: int = Query(default=30), key: str | None = Query(default=None, max_length=200),
                         limit: int = Query(default=100, ge=1, le=500), admin=Depends(admin_dependency)):
            check_days(days)
            return await self.visits(days, key, limit)

        @router.delete('/data')
        async def delete_data(admin=Depends(admin_dependency)):
            result = await self.db.company_visits.delete_many({})
            return {'deleted': result.deleted_count}

        return router
