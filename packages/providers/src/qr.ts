/** 二维码生成工具（SVG，无原生依赖，R2/MinIO/Workers 均可用） */
import QRCode from 'qrcode';

export async function generateQrSvg(content: string, margin = 1): Promise<string> {
  return QRCode.toString(content, {
    type: 'svg',
    margin,
    errorCorrectionLevel: 'M',
    color: { dark: '#111827', light: '#ffffff' },
  });
}

export async function generateQrDataUrl(content: string): Promise<string> {
  return QRCode.toDataURL(content, { margin: 1, width: 256, errorCorrectionLevel: 'M' });
}
