// About: the app version and where to find the company.
import * as Application from "expo-application";
import Constants from "expo-constants";
import * as WebBrowser from "expo-web-browser";
import { FileLock2, FileText, Globe, Phone } from "lucide-react-native";
import { Image, Linking, View } from "react-native";
import { Card, IconTile, Page, Row, TopBar, Txt } from "@/components/ui";
import { WEBSITE } from "@/api";
import { useSession } from "@/session";
import { COMPANY, t } from "@/strings";
import { c, space } from "@/theme";

export default function AboutScreen() {
  const { me } = useSession();
  const version = Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? "1.0.0";
  const build = Application.nativeBuildVersion;
  const phone = me?.support?.phone;
  const web = (path: string) => () => void WebBrowser.openBrowserAsync(`${WEBSITE}${path}`);
  return (
    <View style={{ flex: 1, backgroundColor: c.ice }}>
      <TopBar title="About" />
      <Page>
        <Card style={{ padding: 24, alignItems: "center", gap: 8 }}>
          <Image source={require("../../assets/logo-navy.png")} style={{ width: 220, height: 56 }} resizeMode="contain" accessibilityLabel={COMPANY} />
          <Txt v="title" center style={{ marginTop: 8 }}>{t.welcome.title}</Txt>
          <Txt center color={c.muted}>{t.welcome.tagline}</Txt>
          <Txt v="small" center style={{ marginTop: 6 }} testID="app-version">Version {version}{build ? ` (${build})` : ""}</Txt>
          {me?.demo_mode && <Txt v="small" center color={c.umber}>Demo build. Everything shown is sample data.</Txt>}
        </Card>
        <Card style={{ marginTop: space.lg }}>
          <Row title="Website" subtitle={WEBSITE.replace(/^https?:\/\//, "")} icon={<IconTile icon={Globe} size={38} />} onPress={web("")} more="Opens in the browser" />
          {!!phone && <Row title={me?.support?.phone_label ?? "Call us"} subtitle={[phone, me?.support?.hours_label].filter(Boolean).join(" · ")} icon={<IconTile icon={Phone} size={38} bg={c.mint} fg={c.forest} />} onPress={() => void Linking.openURL(`tel:${phone.replace(/[^\d+]/g, "")}`)} />}
          <Row title="Privacy" icon={<IconTile icon={FileLock2} size={38} />} onPress={web("/privacy-policy")} more="Opens on our website" />
          <Row title="Terms" icon={<IconTile icon={FileText} size={38} />} onPress={web("/terms-of-service")} more="Opens on our website" last />
        </Card>
        <Txt v="small" center style={{ marginTop: space.lg }}>© {new Date().getFullYear()} {COMPANY}</Txt>
      </Page>
    </View>
  );
}
