import Link from 'next/link';
import { LOGO_BOX, LOGO_PATH } from './logo-paths';

const viewBox = `0 0 ${LOGO_BOX.width} ${LOGO_BOX.height}`;

/**
 * Defines the logo once per page. Every <LogoMark> draws it with <use>, so the outlines are not repeated in the
 * HTML. Kept off-screen rather than display:none, which some browsers treat as "do not draw" for <use>.
 */
export function LogoDefs() {
  return (
    <svg width="0" height="0" aria-hidden="true" focusable="false" style={{ position: 'absolute' }}>
      <symbol id="studyarchive-logo" viewBox={viewBox}>
        <path d={LOGO_PATH} fillRule="evenodd" />
      </symbol>
    </svg>
  );
}

/** The StudyArchive wordmark, in the surrounding text colour. Pass `label` when it is not next to its own name. */
export function LogoMark({ className = '', label }: { className?: string; label?: string }) {
  return (
    <svg
      className={`logo-mark ${className}`.trim()}
      viewBox={viewBox}
      focusable="false"
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      <use href="#studyarchive-logo" />
    </svg>
  );
}

/**
 * The logo as the link back to the home page, in the header and in the footer. The graphic is the visible label; the
 * text is for assistive technology. It has no hover effect.
 */
export function Logo({ markClassName }: { markClassName?: string }) {
  return (
    <Link href="/" className="logo-link">
      <LogoMark className={markClassName} />
      <span className="visually-hidden">StudyArchive home</span>
    </Link>
  );
}
