// Knowledge base: short guides, with search.
import { useLocalSearchParams, useRouter } from "expo-router";
import { BookOpen, Search } from "lucide-react-native";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { Choices } from "@/components/forms";
import { Card, Chip, EmptyState, Input, Load, Page, Rise, TopBar, Txt } from "@/components/ui";
import type { KbArticle } from "@/api";
import { useSaved } from "@/data";
import { t } from "@/strings";
import { c, space } from "@/theme";

export default function KnowledgeBase() {
  const router = useRouter();
  const params = useLocalSearchParams<{ q?: string }>();
  const [text, setText] = useState(params.q ?? "");
  const [query, setQuery] = useState(text.trim());
  const [category, setCategory] = useState("");
  // Search a moment after the person stops typing.
  useEffect(() => { const timer = setTimeout(() => setQuery(text.trim()), 300); return () => clearTimeout(timer); }, [text]);
  const cats = useSaved<{ items: string[] }>(["kb-categories"], "/kb/categories");
  const list = useSaved<KbArticle[]>(["kb", query, category], "/kb", { query, category });
  return (
    <View style={{ flex: 1, backgroundColor: c.ice }}>
      <TopBar title="Knowledge base" />
      <Page keyboard onRefresh={() => list.refetch()} refreshing={list.isRefetching}>
        <View style={{ marginBottom: space.md }}>
          <View style={{ position: "absolute", left: 14, top: 16, zIndex: 1 }}><Search size={18} color={c.muted} /></View>
          <Input value={text} onChangeText={setText} placeholder="What do you need help with?" accessibilityLabel="Search the knowledge base" returnKeyType="search" autoCapitalize="none" testID="kb-search" style={{ paddingLeft: 42 }} />
        </View>
        {!!cats.data?.items.length && <View style={{ marginBottom: space.md }}><Choices scroll label="Topics" value={category} onChange={setCategory} options={[{ value: "", label: "All topics" }, ...cats.data.items.map((x) => ({ value: x, label: x }))]} /></View>}
        <Load q={list} empty={<Card><EmptyState icon={BookOpen} title={query ? "No guide matches that" : "No guides yet"} text={query ? "Try other words, or send us a request." : undefined} action={t.getHelpNow} onAction={() => router.push("/requests/new")} /></Card>}>
          {(items) => (
            <View style={{ gap: space.md }}>
              {items.map((a, i) => (
                <Rise key={a.id} i={Math.min(i, 6)}><Card onPress={() => router.push(`/kb/${a.id}`)} hint="Opens the guide" style={{ padding: space.lg, gap: 6 }}>
                  <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}><Chip tone="blue">{a.category}</Chip>{a.for_org && <Chip>For your organization</Chip>}</View>
                  <Txt v="heading">{a.title}</Txt>
                  <Txt v="small">{a.steps?.length ? `${a.steps.length} steps` : "Guide"}</Txt>
                </Card></Rise>
              ))}
            </View>
          )}
        </Load>
      </Page>
    </View>
  );
}
