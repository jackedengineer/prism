import { allowanceView, companiesOf, isAllowed, whatToDo } from "@prism/client";
import { useAnswering } from "@prism/client/react";
import { type AccountInfo, PAGES, SUPPORT_EMAIL } from "@prism/protocol";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { type ReactNode, useEffect, useState } from "react";
import { Linking, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useServices } from "@/app-context";
import { useAllowance } from "@/components/allowance";
import { Button } from "@/components/button";
import { CompanyFacts } from "@/components/company-facts";
import { Icon } from "@/components/icon";
import { Press } from "@/components/press";
import { Sheet } from "@/components/sheet";
import { Text } from "@/components/text";
import { PRISM_URL } from "@/config";
import { useGuest } from "@/guest";
import { size, space, useTheme } from "@/theme";

const openPage = (path: string) => void WebBrowser.openBrowserAsync(`${PRISM_URL}${path}`);

/**
 * Settings (brief B13): who is signed in, what is used of today, who gets messages, help, and
 * the way out. Someone who isn't signed in finds the way in, and help and the policies.
 */
export function Settings() {
  const { color } = useTheme();
  const guest = useGuest();
  return (
    <SafeAreaView edges={["top", "bottom"]} style={[styles.page, { backgroundColor: color.page }]}>
      <View style={[styles.bar, { borderColor: color.line }]}>
        <Press
          accessibilityLabel="Back"
          onPress={() => router.back()}
          hitSlop={8}
          style={styles.back}
        >
          <Icon name="back" color={color.text} />
        </Press>
        <Text variant="heading" accessibilityRole="header">
          Settings
        </Text>
      </View>
      <ScrollView contentContainerStyle={styles.column}>
        {guest ? (
          <Section title="Account">
            <Text variant="ui" color="textSoft">
              You’re not signed in. Sign in to keep your threads, on your phone and the web.
            </Text>
            <Button
              kind="main"
              label="Sign in"
              style={styles.start}
              onPress={() => guest.signIn("button")}
            />
          </Section>
        ) : (
          <>
            <Account />
            <Usage />
            <Companies />
          </>
        )}
        <Section title="Help and policies">
          <LinkRow
            label={`Write to us: ${SUPPORT_EMAIL}`}
            onPress={() => void Linking.openURL(`mailto:${SUPPORT_EMAIL}`).catch(() => {})}
          />
          <LinkRow label="Help" onPress={() => openPage(PAGES.support)} />
          <LinkRow label="Privacy policy" onPress={() => openPage(PAGES.privacy)} />
          <LinkRow label="Terms" onPress={() => openPage(PAGES.terms)} />
        </Section>
        {!guest && <DeleteAccount />}
      </ScrollView>
    </SafeAreaView>
  );
}

function Section(props: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text variant="heading" accessibilityRole="header">
        {props.title}
      </Text>
      {props.children}
    </View>
  );
}

function LinkRow(props: { label: string; onPress: () => void }) {
  return (
    <Press flat accessibilityRole="link" onPress={props.onPress} style={styles.link}>
      <Text variant="ui" style={styles.underlined}>
        {props.label}
      </Text>
    </Press>
  );
}

function Account() {
  const { app, account, signOut } = useServices();
  const [info, setInfo] = useState<AccountInfo | null>(null);
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    account.info().then(
      (i) => alive && setInfo(i),
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
    };
  }, [account]);

  const leave = () => {
    setBusy(true);
    void signOut();
  };
  const ask = async () => {
    setBusy(true);
    // A failed check counts as something unsent: asking is safer than losing it.
    if (await app.workspace.allSent().catch(() => false)) return leave();
    setBusy(false);
    setAsking(true);
  };

  return (
    <Section title="Account">
      <Text variant="ui" color="textSoft">
        {info
          ? `Signed in as ${info.email ?? "a development account"}`
          : failed
            ? "You’re signed in. Connect to see which account this is."
            : "Checking which account this is"}
      </Text>
      <Button label="Sign out" disabled={busy} style={styles.start} onPress={() => void ask()} />
      {asking && (
        <Sheet label="Sign out and lose what hasn’t been sent?" onClose={() => setAsking(false)}>
          <Text variant="lead" accessibilityRole="header">
            Sign out and lose what hasn’t been sent?
          </Text>
          <Text variant="ui" color="textSoft">
            Some changes made here haven’t reached the server yet. Signing out removes them. Wait
            until the sync line says “Up to date” to keep them.
          </Text>
          <Button kind="main" label="Stay signed in" onPress={() => setAsking(false)} />
          <Button label="Sign out anyway" disabled={busy} onPress={leave} />
        </Sheet>
      )}
    </Section>
  );
}

/**
 * Today's allowance (ADR 0007, decision 4): a bar and the share that is used, as the server
 * counts it, and when it starts again. No amount of money. It is there when the screen opens
 * and changes perhaps once while it is looked at, so nothing about it moves.
 */
function Usage() {
  const allowance = useAllowance();
  const { color } = useTheme();
  const today = allowance?.today;
  const view = today ? allowanceView(today, Date.now()) : null;
  return (
    <Section title="Usage">
      <View style={styles.usage}>
        <Text variant="ui" style={styles.grow}>
          Today’s usage
        </Text>
        {view && (
          <Text variant="ui" style={[styles.strong, styles.tabular]}>
            {view.figure}
          </Text>
        )}
      </View>
      {view && (
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel="Today’s usage"
          accessibilityValue={{
            min: 0,
            max: 100,
            now: view.percent,
            text: `${view.figure}. ${view.sentence}`,
          }}
          style={[styles.meter, { backgroundColor: color.surfaceStrong }]}
        >
          <View style={[styles.used, { backgroundColor: color.tray, width: `${view.percent}%` }]} />
        </View>
      )}
      <Text variant="ui" color="textSoft">
        {view
          ? view.sentence
          : allowance?.unreachable
            ? "Connect to see what you’ve used today."
            : " "}
      </Text>
    </Section>
  );
}

function Companies() {
  const { app } = useServices();
  const { options, disallowCompany } = useAnswering();
  const { color } = useTheme();
  const [open, setOpen] = useState<string | null>(null);
  const companies = companiesOf(options?.models ?? []);
  if (!options || companies.length === 0) return null;
  return (
    <Section title="AI companies">
      <Text variant="ui" color="textSoft">
        Your messages go to a company only after you allow it.
      </Text>
      {companies.map((c) => {
        const allowed = isAllowed(options, c);
        const shown = open === c.id;
        return (
          <View key={c.id} style={[styles.company, { borderColor: color.line }]}>
            <Text variant="ui" style={styles.strong}>
              {c.name}
            </Text>
            <Text variant="ui" color="textSoft">
              {allowed
                ? "Can receive your messages."
                : "Not allowed. Prism asks you before anything is sent."}
            </Text>
            {allowed && (
              <Button
                label={`Stop sending to ${c.name}`}
                style={styles.start}
                onPress={() =>
                  void disallowCompany(c.id).catch((err: unknown) =>
                    app.log.error("models.save_failed", { err }),
                  )
                }
              />
            )}
            <Press
              flat
              accessibilityState={{ expanded: shown }}
              onPress={() => setOpen(shown ? null : c.id)}
              style={styles.link}
            >
              <Text variant="ui" style={styles.underlined}>
                What {c.name} gets
              </Text>
            </Press>
            {shown && <CompanyFacts company={c} />}
          </View>
        );
      })}
    </Section>
  );
}

function DeleteAccount() {
  const { app, deleteAccount } = useServices();
  const [state, setState] = useState<"idle" | "asking" | "deleting" | "failed">("idle");
  const [advice, setAdvice] = useState("");
  const close = () => {
    if (state !== "deleting") setState("idle");
  };
  const remove = async () => {
    setState("deleting");
    try {
      await deleteAccount();
    } catch (err) {
      app.log.warn("account.delete_failed", { err });
      setAdvice(whatToDo(err));
      setState("failed");
    }
  };
  return (
    <Section title="Delete account">
      <Text variant="ui" color="textSoft">
        Deletes your account, threads and settings for good, on every device.
      </Text>
      <LinkRow label="What is deleted, and when" onPress={() => openPage(PAGES.deleteAccount)} />
      <Button label="Delete account" style={styles.start} onPress={() => setState("asking")} />
      {state !== "idle" && (
        <Sheet label="Delete your account?" onClose={close}>
          <Text variant="lead" accessibilityRole="header">
            Delete your account?
          </Text>
          <Text variant="ui" color="textSoft">
            This deletes your threads, settings and sign-in details for good, on every device. It
            can’t be undone, and we can’t get anything back for you.
          </Text>
          {state === "failed" && (
            <Text variant="ui" color="danger" accessibilityRole="alert">
              Your account wasn’t deleted. {advice}
            </Text>
          )}
          <Button
            kind="ink"
            label={state === "deleting" ? "Deleting" : "Delete for good"}
            disabled={state === "deleting"}
            onPress={() => void remove()}
          />
          <Button label="Keep my account" disabled={state === "deleting"} onPress={close} />
        </Sheet>
      )}
    </Section>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  bar: {
    minHeight: size.headerHeight,
    flexDirection: "row",
    alignItems: "center",
    gap: space.tight,
    paddingRight: space.page,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  back: {
    width: size.tap.android,
    height: size.tap.android,
    alignItems: "center",
    justifyContent: "center",
  },
  column: { padding: space.page, paddingBottom: space.turn, gap: space.section },
  section: { gap: space.small },
  start: { alignSelf: "flex-start" },
  grow: { flex: 1 },
  usage: { flexDirection: "row", alignItems: "baseline", gap: space.base },
  tabular: { fontVariant: ["tabular-nums"] },
  meter: { height: 6, borderRadius: 3, overflow: "hidden" },
  used: { height: 6, borderRadius: 3 },
  strong: { fontFamily: "Figtree_600SemiBold" },
  link: { minHeight: size.tap.android, justifyContent: "center", alignSelf: "flex-start" },
  underlined: { textDecorationLine: "underline" },
  company: { gap: space.small, paddingTop: space.medium, borderTopWidth: StyleSheet.hairlineWidth },
});
