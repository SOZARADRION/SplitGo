import { useRouter } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";
import { useSession } from "@/auth/session";
import { FormError, FormScreen, PrimaryButton, TextField } from "@/components/form";
import { Card, SecondaryButton } from "@/components/ui";
import { errorMessage, invitesApi, type InvitePreview } from "@/lib/api";
import { spacing, useColors } from "@/lib/theme";

/** Entrar num grupo pelo código de convite que o dono compartilhou. */
export default function JoinScreen() {
  const { session } = useSession();
  const router = useRouter();
  const c = useColors();
  const token = session?.token ?? "";

  const [code, setCode] = useState("");
  const [invite, setInvite] = useState<InvitePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function lookup() {
    if (!code.trim()) return setError("Digite o código de convite");
    setBusy(true);
    setError(null);
    try {
      setInvite(await invitesApi.get(token, code));
    } catch (err) {
      setError(errorMessage(err, "Não foi possível abrir o convite."));
    } finally {
      setBusy(false);
    }
  }

  async function join(memberId?: string) {
    setBusy(true);
    setError(null);
    try {
      const { groupId } = await invitesApi.join(token, code, memberId);
      router.replace({ pathname: "/groups/[groupId]", params: { groupId } });
    } catch (err) {
      setError(errorMessage(err, "Não foi possível entrar no grupo."));
      setBusy(false);
    }
  }

  if (!invite) {
    return (
      <FormScreen>
        <Text style={{ color: c.textMuted }}>Peça o código a quem criou o grupo. Ele aparece na tela do grupo.</Text>
        <FormError message={error} />
        <TextField
          label="Código de convite"
          value={code}
          onChangeText={setCode}
          placeholder="Ex.: K7MQ2XRPHA"
          autoCapitalize="characters"
          autoCorrect={false}
          autoFocus
          maxLength={32}
          returnKeyType="go"
          onSubmitEditing={lookup}
        />
        <PrimaryButton title="Continuar" onPress={lookup} loading={busy} />
      </FormScreen>
    );
  }

  const open = invite.members.filter((m) => !m.claimed);
  return (
    <FormScreen>
      <Text style={{ color: c.text, fontSize: 20, fontWeight: "800" }}>{invite.groupName}</Text>
      <FormError message={error} />
      {open.length ? (
        <Card style={{ gap: spacing.sm }}>
          <Text style={{ color: c.text, fontWeight: "700" }}>Você já está na lista?</Text>
          <Text style={{ color: c.textMuted }}>Escolha o seu nome para ficar com as despesas já lançadas.</Text>
          <View style={{ gap: spacing.sm }}>
            {open.map((m) => (
              <SecondaryButton key={m.id} title={`Sou ${m.name}`} disabled={busy} onPress={() => join(m.id)} />
            ))}
          </View>
        </Card>
      ) : null}
      <PrimaryButton title="Sou novo no grupo" onPress={() => join()} loading={busy} />
    </FormScreen>
  );
}
