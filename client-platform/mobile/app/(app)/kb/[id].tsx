// One guide. It ends with "Did this help?" and a way to reach a person.
import { useLocalSearchParams, useRouter } from "expo-router";
import { ThumbsDown, ThumbsUp } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { Steps } from "@/components/content";
import { Button, Card, Chip, fail, Load, Page, Skeleton, TopBar, Txt } from "@/components/ui";
import { post, type KbArticle } from "@/api";
import { useSaved } from "@/data";
import { t } from "@/strings";
import { c, space } from "@/theme";

export default function ArticleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const q = useSaved<KbArticle>(["kb-article", id], `/kb/${id}`);
  const [sent, setSent] = useState(false);
  const feedback = async (helpful: boolean) => { try { await post(`/kb/${id}/feedback`, { helpful }); setSent(true); } catch (e) { fail(e); } };
  return (
    <View style={{ flex: 1, backgroundColor: c.ice }}>
      <TopBar title="Guide" />
      <Page onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
        <Load q={q} skeleton={<Skeleton h={340} r={14} />}>
          {(a) => (
            <Card style={{ padding: space.xl, gap: 14 }}>
              <View style={{ alignSelf: "flex-start" }}><Chip tone="blue">{a.category}</Chip></View>
              <Txt v="display" accessibilityRole="header" style={{ fontSize: 25, lineHeight: 31 }}>{a.title}</Txt>
              {!!a.steps?.length && <Steps steps={a.steps} />}
              {!!a.body && <Txt selectable style={{ fontSize: 16, lineHeight: 25 }}>{a.body}</Txt>}
              <View style={{ borderTopWidth: 1, borderTopColor: c.ice, paddingTop: 14, gap: 10 }}>
                {sent ? <Txt v="label" color={c.forest}>Thank you for telling us.</Txt> : (
                  <>
                    <Txt v="heading">Did this help?</Txt>
                    <View style={{ flexDirection: "row", gap: 10 }}>
                      <Button title={t.thatSolvedIt} kind="success" small icon={ThumbsUp} onPress={() => void feedback(true)} style={{ flex: 1 }} testID="kb-helped" />
                      <Button title="Not really" kind="outline" small icon={ThumbsDown} onPress={() => void feedback(false)} style={{ flex: 1 }} />
                    </View>
                  </>
                )}
                <Txt v="small" style={{ marginTop: 4 }}>Still need help?</Txt>
                <Button title="Get help" kind="amber" onPress={() => router.push(`/requests/new?article=${encodeURIComponent(a.title)}`)} testID="kb-get-help" />
              </View>
            </Card>
          )}
        </Load>
      </Page>
    </View>
  );
}
