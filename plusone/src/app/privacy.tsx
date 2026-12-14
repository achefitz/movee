import { StyleSheet, Text } from 'react-native';
import { Screen } from '../components/Screen';
import { BackButton, H1, H2, Note, Sub } from '../components/ui';
import { color, font } from '../lib/theme';

const P = ({ children }: { children: string }) => <Text style={s.p}>{children}</Text>;

/** Plain-language privacy policy (also the URL Google's sign-in setup asks for). */
export default function PrivacyScreen() {
  return (
    <Screen>
      <BackButton />
      <H1>Privacy policy</H1>
      <Sub>PlusOne helps friends find people to see movies with. Last updated December 2026.</Sub>

      <H2>What we collect</H2>
      <P>Your email address, which you sign in with. If you use Google, Google shares your name, email and profile photo with us; we keep your name and email.</P>
      <P>The first name, last initial and username you choose. Other people see your first name, last initial and username, never your email or full last name.</P>
      <P>What you do in the app: groups you start or join, seats you post, messages in group chats, friends you add, people you block or report.</P>
      <P>The ZIP code and theater you pick stay on your device. The server only notes which theater was picked (not by whom) so it can load that theater’s showtimes.</P>

      <H2>How it’s used</H2>
      <P>Only to run PlusOne: signing you in, showing your groups and friends, and keeping people safe (blocks and reports). No ads, no tracking across other sites, and we never sell or share your information.</P>

      <H2>Where it’s stored</H2>
      <P>Accounts and app data are stored with Supabase; the website is hosted on Render. Sign-in emails are sent through an email service. Showtimes come from Google via SerpApi and film details from TMDB; none of them receive your personal information.</P>

      <H2>Your choices</H2>
      <P>You can leave any group, remove friends, block people and sign out at any time. To delete your account and everything tied to it, email the support address shown on the Google sign-in screen (or reply to any PlusOne email) and it will be deleted within 30 days.</P>

      <Note style={{ marginTop: 24 }}>Questions? Use the same support address.</Note>
    </Screen>
  );
}

const s = StyleSheet.create({
  p: { color: color.ink, fontFamily: font.regular, fontSize: 15, lineHeight: 22, marginBottom: 10 },
});
