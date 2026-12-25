// Profile: name and phone, and the request to delete the account.
import { Trash2 } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { Sheet } from "@/components/forms";
import { Button, Card, fail, Field, Input, Page, toast, TopBar, Txt } from "@/components/ui";
import { patch, post } from "@/api";
import { Problem } from "@/screens/request-forms";
import { useSession } from "@/session";
import { COMPANY, t } from "@/strings";
import { c, space } from "@/theme";

export default function ProfileScreen() {
  const { me, reloadMe } = useSession();
  const [name, setName] = useState(me?.user.name ?? "");
  const [phone, setPhone] = useState(me?.user.phone ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [deleting, setDeleting] = useState(false);
  const save = async () => {
    setBusy("save"); setError(null);
    try { await patch("/me", { name: name.trim(), phone: phone.trim() }); await reloadMe(); toast("Saved."); } catch (e) { setError(e); }
    finally { setBusy(null); }
  };
  const askDeletion = async () => {
    setBusy("delete");
    try { const r = await post<{ detail: string }>("/me/deletion-request"); await reloadMe(); setDeleting(false); toast(r.detail); } catch (e) { fail(e); }
    finally { setBusy(null); }
  };
  return (
    <View style={{ flex: 1, backgroundColor: c.ice }}>
      <TopBar title="Profile" />
      <Page keyboard>
        <View style={{ gap: space.lg }}>
          <Card style={{ padding: space.lg, gap: 14 }}>
            <Field label="Full name"><Input value={name} onChangeText={setName} maxLength={120} autoComplete="name" autoCapitalize="words" accessibilityLabel="Full name" testID="profile-name" /></Field>
            <Field label="Phone" optional><Input value={phone} onChangeText={setPhone} maxLength={40} keyboardType="phone-pad" autoComplete="tel" accessibilityLabel="Phone" /></Field>
            <Field label="Email" hint="Ask your manager or the service desk to change it."><Input value={me?.user.email ?? ""} editable={false} accessibilityLabel="Email" style={{ backgroundColor: c.ice, color: c.muted }} /></Field>
            <Field label="Role"><Input value={[me?.user.role_label, me?.org?.name].filter(Boolean).join(" · ")} editable={false} accessibilityLabel="Role" style={{ backgroundColor: c.ice, color: c.muted }} /></Field>
            <Problem error={error} />
            <Button title={t.save} kind="navy" loading={busy === "save"} disabled={name.trim().length < 2} onPress={() => void save()} testID="save-profile" />
          </Card>
          <Card style={{ padding: space.lg, gap: 8 }}>
            <Txt v="title" style={{ fontSize: 19 }}>Delete my account</Txt>
            <Txt color={c.muted}>{me?.user.deletion_requested ? `We have your request. ${COMPANY} will delete your account and confirm by email.` : `Ask ${COMPANY} to delete your account. Your name is removed from past requests.`}</Txt>
            {!me?.user.deletion_requested && <Button title="Ask to delete my account" kind="outline" icon={Trash2} onPress={() => setDeleting(true)} style={{ marginTop: 6 }} testID="ask-deletion" />}
          </Card>
        </View>
      </Page>
      <Sheet open={deleting} onClose={() => setDeleting(false)} title="Delete your account?" text="We delete your account and remove your name from past requests. This cannot be undone. Your organization keeps its requests.">
        <Button title="Yes, delete my account" kind="danger" loading={busy === "delete"} onPress={() => void askDeletion()} testID="confirm-deletion" />
        <Button title={t.cancel} kind="outline" onPress={() => setDeleting(false)} />
      </Sheet>
    </View>
  );
}
