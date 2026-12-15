import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { Platform } from "react-native";

export interface ReceiptImage {
  uri: string;
  name: string;
  mimeType: string;
}

export class PermissionDeniedError extends Error {}

/** Lado maior da imagem enviada: nítido o bastante para ler o cupom e bem abaixo de 5 MB. */
const MAX_SIDE = 2000;

/**
 * Prepara uma foto do celular para envio: JPEG (o iPhone salva em HEIC, que a
 * API não aceita) com no máximo 2000 px no lado maior.
 *
 * A redução acontece DURANTE a leitura (maxWidth/maxHeight), então a foto
 * inteira nunca entra na memória: câmeras de 50 MP geram ~200 MB de bitmap, o
 * que derrubava o app em celulares com pouca RAM.
 */
export async function prepareReceiptImage(uri: string): Promise<ReceiptImage> {
  const context = ImageManipulator.manipulate(uri, { maxWidth: MAX_SIDE, maxHeight: MAX_SIDE });
  const rendered = await context.renderAsync();
  const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
  return { uri: saved.uri, name: "recibo.jpg", mimeType: "image/jpeg" };
}

/**
 * Escolhe uma imagem: da galeria (celular) ou um arquivo (web; ali "camera"
 * também abre o seletor de arquivo). Retorna null se o usuário cancelar.
 * Deve ser chamada a partir de um toque do usuário (exigência do navegador na web).
 *
 * No celular, a foto tirada na hora usa a câmera dentro do app
 * (components/receipt-camera.tsx): abrir o app de câmera do sistema fazia o
 * Android encerrar o Expo Go em aparelhos com pouca memória.
 */
export async function pickReceiptImage(source: "camera" | "library"): Promise<ReceiptImage | null> {
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 1 };
  const result =
    source === "camera" && Platform.OS === "web"
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];

  if (Platform.OS === "web") {
    // O navegador entrega o arquivo original; a API valida o formato.
    return { uri: asset.uri, name: asset.fileName ?? "recibo.jpg", mimeType: asset.mimeType ?? "image/jpeg" };
  }
  return prepareReceiptImage(asset.uri);
}
