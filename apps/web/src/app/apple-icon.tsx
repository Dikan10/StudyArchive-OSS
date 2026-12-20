import { ImageResponse } from 'next/og';
import { MONOGRAM_BOX, MONOGRAM_PATH } from '@/components/logo-paths';

export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

/** Home-screen icon: the A and its swoosh, paper-coloured, on the ink tile (iOS rounds the corners itself). */
export default function AppleIcon() {
  const width = 124;
  const height = Math.round((width * MONOGRAM_BOX.height) / MONOGRAM_BOX.width);
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0a090c' }}>
        <svg width={width} height={height} viewBox={`${MONOGRAM_BOX.x} ${MONOGRAM_BOX.y} ${MONOGRAM_BOX.width} ${MONOGRAM_BOX.height}`}>
          <path d={MONOGRAM_PATH} fill="#e9e6df" fillRule="evenodd" />
        </svg>
      </div>
    ),
    { ...size },
  );
}
