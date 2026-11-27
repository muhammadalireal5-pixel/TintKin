"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { SessionProvider, useSession, signOut } from "next-auth/react";

const AuthContext = createContext({
  user: null,
  loading: true,
  signOutUser: async () => {},
});

export const useAuthContext = () => useContext(AuthContext);

function InnerAuthProvider({ children }) {
  const { data: session, status } = useSession();

  // If the session endpoint errors or hangs, Auth.js stays "loading" forever and every
  // skeleton spins indefinitely. Give up after a few seconds and treat it as signed out.
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    if (status !== "loading") return;
    const t = setTimeout(() => setTimedOut(true), 8000);
    return () => clearTimeout(t);
  }, [status]);

  const user = useMemo(() => {
    if (!session?.user) return null;
    return {
      uid: session.user.id || "",
      id: session.user.id || "",
      email: session.user.email || "",
      displayName: session.user.name || "",
      name: session.user.name || "",
      photoURL: session.user.image || null,
      image: session.user.image || null,
    };
  }, [session]);

  const signOutUser = async () => {
    // Navigate ourselves with a relative path: Auth.js builds its redirect URL
    // from NEXTAUTH_URL (localhost), which is unreachable from a phone on the LAN.
    await signOut({ redirect: false });
    window.location.assign("/");
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading: status === "loading" && !timedOut,
        signOutUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function AuthProvider({ children }) {
  return (
    <SessionProvider>
      <InnerAuthProvider>{children}</InnerAuthProvider>
    </SessionProvider>
  );
}
