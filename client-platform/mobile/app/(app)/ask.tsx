// Ask a question (next release, behind a switch). In this version the answer is the best-matching guide
// of the knowledge base, shown as it is written. No language model is involved.
import { useRouter } from "expo-router";
import { Sparkles, ThumbsUp } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import Animated, { FadeInDown, useReducedMotion } from "react-native-reanimated";
import { Steps } from "@/components/content";
import { Button, Card, Field, Input, Page, Tap, toast, TopBar, Txt } from "@/components/ui";
import { post } from "@/api";
import type { Answer } from "@/content";
import { Problem } from "@/screens/request-forms";
import { t } from "@/strings";
import { c, space } from "@/theme";

export default function AskScreen() {
  const router = useRouter();
  const reduce = useReducedMotion();
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [told, setTold] = useState(false);
  const ask = async () => {
    if (question.trim().length < 3) return;
    setBusy(true); setError(null); setAnswer(null); setTold(false);
    try { setAnswer(await post<Answer>("/assistant/ask", { question: question.trim() })); } catch (e) { setError(e); }
    finally { setBusy(false); }
  };
  const solved = async (ok: boolean) => {
    setTold(true);
    try { await post(`/assistant/${answer!.conversation_id}/feedback`, { solved: ok }); } catch { /* the answer on screen matters more than the feedback */ }
    if (ok) toast("Good to hear."); else router.push(`/requests/new?article=${encodeURIComponent(answer?.answer?.title ?? "")}`);
  };
  return (
    <View style={{ flex: 1, backgroundColor: c.ice }}>
      <TopBar title="Ask a question" />
      <Page keyboard>
        <View style={{ gap: space.md }}>
          <Field label="What do you need help with?" hint="We look for the guide that fits best.">
            <Input value={question} onChangeText={(v) => { setQuestion(v); setAnswer(null); }} maxLength={300} returnKeyType="search" onSubmitEditing={() => void ask()} placeholder="For example: how do I set up email on my phone" accessibilityLabel="Your question" testID="ask-input" />
          </Field>
          <Button title="Get an answer" kind="navy" icon={Sparkles} loading={busy} disabled={question.trim().length < 3} onPress={() => void ask()} testID="ask-send" />
          <Problem error={error} />
          {answer && (
            <Animated.View entering={reduce ? undefined : FadeInDown.duration(300)} accessibilityLiveRegion="polite">
              {answer.answer ? (
                <Card style={{ padding: space.xl, gap: 12, borderColor: "rgba(8,76,152,0.3)" }}>
                  <Txt v="eyebrow">{answer.source_label}</Txt>
                  <Txt v="title" accessibilityRole="header">{answer.answer.title}</Txt>
                  <Steps steps={answer.answer.steps ?? []} />
                  {!!answer.answer.body && <Txt color={c.muted}>{answer.answer.body}</Txt>}
                  {told ? <Txt v="label" color={c.forest}>Thank you for telling us.</Txt> : (
                    <View style={{ gap: 10, borderTopWidth: 1, borderTopColor: c.ice, paddingTop: 12 }}>
                      <Button title={t.thatSolvedIt} kind="success" icon={ThumbsUp} onPress={() => void solved(true)} testID="ask-solved" />
                      <Button title={t.talkToAPerson} kind="outline" onPress={() => void solved(false)} testID="ask-person" />
                    </View>
                  )}
                  {answer.related.length > 0 && (
                    <View style={{ gap: 2 }}>
                      <Txt v="small">Related guides</Txt>
                      {answer.related.map((r) => <Tap key={r.id} role="link" label={`Open the guide ${r.title}`} onPress={() => router.push(`/kb/${r.id}`)} style={{ minHeight: 40, justifyContent: "center" }}><Txt v="label" color={c.navy} style={{ textDecorationLine: "underline" }}>{r.title}</Txt></Tap>)}
                    </View>
                  )}
                </Card>
              ) : (
                <Card style={{ padding: space.xl, gap: 10 }}>
                  <Txt v="title" style={{ fontSize: 19 }}>We do not have a guide for that yet</Txt>
                  <Txt color={c.muted}>Send us a request and a person will help you.</Txt>
                  <Button title={t.talkToAPerson} kind="amber" onPress={() => router.push("/requests/new")} />
                </Card>
              )}
            </Animated.View>
          )}
        </View>
      </Page>
    </View>
  );
}
