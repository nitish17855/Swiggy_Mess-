import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

// Generates a real scannable QR code locally from an opaque demo redemption token ONLY.
// Never encodes payment links, phone numbers, names, or personal data.
export function QrCodeBox({ token, codeLabel }) {
  const [dataUrl, setDataUrl] = useState('');

  useEffect(() => {
    let active = true;
    if (!token) {
      setDataUrl('');
      return undefined;
    }
    QRCode.toDataURL(token, {
      errorCorrectionLevel: 'M',
      margin: 4,
      width: 480,
      color: { dark: '#202320', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [token]);

  if (!token) return null;

  return (
    <div className="stack-sm" style={{ alignItems: 'center' }}>
      <div className="qr-frame">
        {dataUrl ? (
          <img
            src={dataUrl}
            alt={`Single-use pickup QR code corresponding to 6-digit code ${codeLabel}`}
            width="240"
            height="240"
          />
        ) : (
          <span className="xsmall muted">Generating QR…</span>
        )}
      </div>
    </div>
  );
}
