import { Scroll, Text, View } from "nsh";
import { cancelSignIn, isDemo, session, signInWithGitHub } from "../store";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { Spinner } from "../ui/Surface";
import { Logo } from "../components/Logo";

function GitHubButton() {
  return (
    <Button variant="primary" size="lg" class="w-full" onPress={() => signInWithGitHub()} testID="sign-in-github">
      <Icon name="github" size={17} class="tint-primary-foreground" />
      <Text class="text-sm font-semibold text-primary-foreground">使用 GitHub 继续</Text>
    </Button>
  );
}

function Waiting() {
  return (
    <View class="gap-3">
      <Button variant="primary" size="lg" class="w-full" disabled busy testID="sign-in-waiting">
        <Spinner size={16} class="tint-primary-foreground" />
        <Text class="text-sm font-semibold text-primary-foreground">正在等待 GitHub 授权…</Text>
      </Button>
      <Text class="text-xs text-muted-foreground text-center leading-relaxed">
        请在浏览器中完成 GitHub 授权，完成后会自动返回 Luna。
      </Text>
      <Button variant="ghost" size="sm" class="w-full" onPress={() => cancelSignIn()} testID="sign-in-cancel">
        <Text class="text-[13px] font-medium text-muted-foreground">取消</Text>
      </Button>
    </View>
  );
}

/** The signed-out screen: GitHub OAuth sign-in. */
export function SignInPage() {
  const status = () => session().status;
  const error = () => session().error;
  return (
    <View class="flex-1 bg-muted/30">
      <View class="h-11 shrink-0" desktop={{ windowDrag: true }} />
      <Scroll
        style={{ flex: 1 }}
        contentClass="grow items-center justify-center px-6 pb-[calc(env(safe-area-inset-bottom)+32px)] pt-4"
      >
        <View class="w-full max-w-[400px] items-center gap-6">
          <View class="items-center gap-3.5">
            <Logo size="lg" withText={false} />
            <View class="items-center gap-1.5">
              <Text class="text-2xl font-semibold tracking-tight text-foreground">登录 Luna</Text>
              <Text class="text-sm text-muted-foreground text-center leading-relaxed">
                验证码，一闪即达。登录后，在所有设备上同步你的验证码与验证链接。
              </Text>
            </View>
          </View>

          <View class="w-full rounded-xl border border-border bg-card p-6 gap-4 shadow-sm">
            <If when={status() === "signingIn"} else={<GitHubButton />}>
              <Waiting />
            </If>
            <If when={error()}>
              {(message) => (
                <View class="flex-row items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2.5" role="alert">
                  <Icon name="circle-alert" size={15} class="tint-destructive" />
                  <Text class="flex-1 text-[13px] text-destructive leading-relaxed">{message()}</Text>
                </View>
              )}
            </If>
            <View class="flex-row items-center justify-center gap-2">
              <Icon name="shield-check" size={14} class="tint-muted-foreground" />
              <Text class="text-xs text-muted-foreground">通过 GitHub OAuth 安全登录，无需密码</Text>
            </View>
          </View>

          <If when={isDemo}>
            <View class="w-full flex-row items-start gap-2 rounded-lg border border-dashed border-border px-3.5 py-3">
              <Icon name="sparkles" size={14} class="tint-muted-foreground" />
              <Text class="flex-1 text-xs text-muted-foreground leading-relaxed">
                演示模式：未配置 Supabase，登录与邮箱绑定将在本地模拟，方便体验全部功能。
              </Text>
            </View>
          </If>

          <Text class="text-xs text-muted-foreground text-center">登录即表示你同意 Luna 的《服务条款》与《隐私政策》</Text>
        </View>
      </Scroll>
    </View>
  );
}
