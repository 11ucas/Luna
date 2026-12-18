import { Text, View, mount } from "nsh";
import { Window } from "nsh/desktop";
import { CapsuleContent, capsuleDisplay } from "./src/components/Capsule";
import { DemoConsentDialog, UnbindDialog } from "./src/components/Dialogs";
import { Logo } from "./src/components/Logo";
import { MobileTabBar } from "./src/components/MobileTabBar";
import { Sidebar } from "./src/components/Sidebar";
import { Toaster } from "./src/components/Toaster";
import { capsulePlacement } from "./src/lib/capsule";
import { AccountsPage } from "./src/pages/AccountsPage";
import { InboxPage } from "./src/pages/InboxPage";
import { SettingsPage } from "./src/pages/SettingsPage";
import { SignInPage } from "./src/pages/SignIn";
import { activeNav, bootstrap, capsule, dismissCapsule, isDesktop, session } from "./src/store";

/** The page for the active navigation item. */
function ActivePage() {
  return <>{activeNav() === "inbox" ? <InboxPage /> : activeNav() === "accounts" ? <AccountsPage /> : <SettingsPage />}</>;
}

function BootSplash() {
  return (
    <View class="flex-1 items-center justify-center gap-4 bg-background">
      <Logo size="lg" withText={false} />
      <Text class="text-sm text-muted-foreground">正在启动 Luna…</Text>
    </View>
  );
}

function SignedInShell() {
  return (
    <View class="flex-1 bg-background">
      <If
        when={isDesktop}
        else={
          <View class="flex-1 bg-background pt-[env(safe-area-inset-top)]">
            <View class="flex-1">
              <ActivePage />
            </View>
            <MobileTabBar />
          </View>
        }
      >
        <View class="flex-1 flex-row bg-background">
          <Sidebar />
          <View class="flex-1 min-w-0 bg-background">
            <ActivePage />
          </View>
        </View>
      </If>
    </View>
  );
}

function AppShell() {
  return (
    <View class="flex-1 bg-background">
      {session().status === "restoring" ? (
        <BootSplash />
      ) : session().status === "signedIn" ? (
        <SignedInShell />
      ) : (
        <SignInPage />
      )}
      <Toaster />
      <DemoConsentDialog />
      <UnbindDialog />
    </View>
  );
}

const FALLBACK_DISPLAY = {
  bounds: { origin: { x: 0, y: 0 }, size: { width: 1440, height: 900 } },
  cutouts: [],
};

/** Where the capsule window opens for the current capsule item. */
function capsuleWindowPlacement() {
  const item = capsule().current;
  const display = capsuleDisplay() ?? FALLBACK_DISPLAY;
  return capsulePlacement(display, item?.kind ?? "code");
}

function App() {
  bootstrap();

  return (
    <>
      <Window
        id="main"
        title="Luna"
        defaultSize={{ width: 1080, height: 720 }}
        minSize={{ width: 880, height: 580 }}
        defaultPosition="center"
        titleBar={{ style: "hidden", height: 44 }}
      >
        <AppShell />
      </Window>
      <If when={isDesktop}>
        <Window
          id="capsule"
          kind="popup"
          title="Luna 提醒"
          open={capsule().current !== null}
          defaultSize={{ width: capsuleWindowPlacement().width, height: capsuleWindowPlacement().height }}
          defaultPosition={{ x: capsuleWindowPlacement().x, y: capsuleWindowPlacement().y }}
          frame="none"
          transparent
          shadow={false}
          level="screenSaver"
          workspaces="all"
          resizable={false}
          movable={false}
          minimizable={false}
          maximizable={false}
          closable={false}
          taskbar={false}
          focusable={false}
          activate={false}
          pointerEvents="box-none"
          onOpenChange={({ open }) => {
            if (!open) dismissCapsule();
          }}
        >
          <CapsuleContent />
        </Window>
      </If>
    </>
  );
}

mount(App);
