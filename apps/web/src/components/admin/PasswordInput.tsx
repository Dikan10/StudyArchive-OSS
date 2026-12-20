'use client';

import { useState, type ComponentProps } from 'react';
import { Eye, EyeSlash } from '@/components/icons';

/**
 * A password field with a button that shows or hides what was typed, as on the sign-in page. The button keeps one name and
 * reports whether it is pressed, so a screen reader says "Show new password, pressed" and not a name that keeps changing.
 * A page that fills the value in itself (a generated password) passes `visible` to reveal it; otherwise the field keeps track.
 */
export function PasswordInput({
  subject,
  visible,
  onVisibleChange,
  className = '',
  ...input
}: Omit<ComponentProps<'input'>, 'type'> & {
  /** What the field holds, for the button's name: "new password" gives "Show new password". */
  subject: string;
  visible?: boolean;
  onVisibleChange?: (visible: boolean) => void;
}) {
  const [own, setOwn] = useState(false);
  const shown = visible ?? own;
  const toggle = () => (onVisibleChange ? onVisibleChange(!shown) : setOwn(!shown));

  return (
    <div className="relative">
      <input {...input} type={shown ? 'text' : 'password'} className={`input pe-12 ${className}`.trim()} />
      <button type="button" className="icon-btn absolute end-0 top-0" onClick={toggle} aria-label={`Show ${subject}`} aria-pressed={shown}>
        {shown ? <EyeSlash size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
      </button>
    </div>
  );
}
