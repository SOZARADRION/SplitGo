import { CameraView, useCameraPermissions } from "expo-camera";
import { useRef, useState } from "react";
import { ActivityIndicator, Linking, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { PrimaryButton } from "@/components/form";
import { radius, spacing } from "@/lib/theme";

/**
 * Câmera dentro do próprio app, em tela cheia, para fotografar o recibo.
 * Evita abrir o app de câmera do sistema: em celulares com pouca memória, o
 * Android encerrava o SplitGo enquanto a câmera do sistema estava aberta.
 */
export function ReceiptCamera({
  visible,
  onCapture,
  onClose,
}: {
  visible: boolean;
  /** uri do arquivo da foto tirada */
  onCapture: (uri: string) => void;
  onClose: () => void;
}) {
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  const [taking, setTaking] = useState(false);

  async function capture() {
    if (!cameraRef.current || taking) return;
    setTaking(true);
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.8 });
      if (photo?.uri) onCapture(photo.uri);
    } finally {
      setTaking(false);
    }
  }

  function close() {
    setReady(false);
    onClose();
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={close} statusBarTranslucent>
      <View style={styles.root}>
        {!permission ? (
          <View style={styles.center}>
            <ActivityIndicator color="#fff" />
          </View>
        ) : !permission.granted ? (
          <SafeAreaView style={styles.center}>
            <Text style={styles.title}>Permita o uso da câmera</Text>
            <Text style={styles.text}>O SplitGo usa a câmera só para fotografar recibos.</Text>
            <View style={{ alignSelf: "stretch", gap: spacing.sm, marginTop: spacing.lg }}>
              {permission.canAskAgain ? (
                <PrimaryButton title="Permitir câmera" onPress={requestPermission} />
              ) : (
                <PrimaryButton title="Abrir configurações" onPress={() => Linking.openSettings()} />
              )}
              <Pressable onPress={close} style={styles.cancelLink} accessibilityRole="button">
                <Text style={styles.text}>Cancelar</Text>
              </Pressable>
            </View>
          </SafeAreaView>
        ) : (
          <>
            <CameraView
              ref={cameraRef}
              style={StyleSheet.absoluteFill}
              facing="back"
              onCameraReady={() => setReady(true)}
            />
            <SafeAreaView style={styles.overlay} pointerEvents="box-none">
              <Text style={styles.hint}>Enquadre o recibo inteiro, com boa luz</Text>
              <View style={styles.controls}>
                <Pressable onPress={close} style={styles.sideButton} accessibilityRole="button">
                  <Text style={styles.sideText}>Cancelar</Text>
                </Pressable>
                <Pressable
                  onPress={capture}
                  disabled={!ready || taking}
                  accessibilityRole="button"
                  accessibilityLabel="Tirar foto do recibo"
                  style={({ pressed }) => [styles.shutter, { opacity: !ready || taking ? 0.5 : pressed ? 0.7 : 1 }]}
                >
                  {taking ? <ActivityIndicator color="#0F172A" /> : <View style={styles.shutterInner} />}
                </Pressable>
                <View style={styles.sideButton} />
              </View>
            </SafeAreaView>
          </>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.lg, gap: spacing.sm },
  title: { color: "#fff", fontSize: 20, fontWeight: "700", textAlign: "center" },
  text: { color: "#CBD5E1", fontSize: 15, textAlign: "center" },
  cancelLink: { alignItems: "center", padding: spacing.md },
  overlay: { flex: 1, justifyContent: "space-between" },
  hint: {
    color: "#fff",
    textAlign: "center",
    marginTop: spacing.lg,
    marginHorizontal: spacing.lg,
    padding: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: "rgba(15,23,42,0.6)",
    overflow: "hidden",
  },
  controls: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xl,
  },
  sideButton: { width: 90, alignItems: "center" },
  sideText: { color: "#fff", fontSize: 16, fontWeight: "600" },
  shutter: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 4,
    borderColor: "#34D399",
  },
  shutterInner: { width: 58, height: 58, borderRadius: 29, backgroundColor: "#fff" },
});
