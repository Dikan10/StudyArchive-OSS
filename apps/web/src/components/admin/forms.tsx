import { WarningCircle } from '@/components/icons';

/** The same rule as the server's, so a short password is caught before the request is sent. */
export const MIN_PASSWORD_LENGTH = 12;

/** A problem with the form as a whole, announced when it appears. A problem with one field goes under that field. */
export const FormError = ({ children }: { children: string }) => (
  <p role="alert" className="notice notice-danger"><WarningCircle size={20} aria-hidden="true" className="mt-0.5 flex-none" />{children}</p>
);
