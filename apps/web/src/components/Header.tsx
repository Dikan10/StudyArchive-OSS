import { Logo } from './Logo';
import { NavLinks } from './NavLinks';

export function Header() {
  return (
    <header className="masthead">
      <div className="page-container py-1">
        <NavLinks logo={<Logo />} />
      </div>
      <div className="rule-double" aria-hidden="true" />
    </header>
  );
}
