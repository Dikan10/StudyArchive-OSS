'use client';

import { createContext, useContext } from 'react';

/** The signed-in administrator, put in place by the admin shell. Only the owner can manage the other administrators. */
export interface CurrentAdmin {
  email: string;
  role: string;
  isOwner: boolean;
}

const AdminContext = createContext<CurrentAdmin>({ email: '', role: '', isOwner: false });

export const AdminProvider = AdminContext.Provider;
export const useAdmin = () => useContext(AdminContext);
