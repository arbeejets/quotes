import { useEffect, useState } from "react";
import { initializeApp } from "firebase/app";
import { GoogleAuthProvider, getAuth, onAuthStateChanged, signInWithPopup, signOut } from "firebase/auth";
import { FIREBASE, USERS } from "./config.js";
import "./gate.css";

const auth = getAuth(initializeApp(FIREBASE));
const logo = `${import.meta.env.BASE_URL}images/logo.png`;

export default function Gate({ children }) {
  const [user, setUser] = useState(undefined);
  const [err, setErr] = useState("");
  useEffect(() => onAuthStateChanged(auth, setUser), []);

  const signIn = () => {
    setErr("");
    signInWithPopup(auth, new GoogleAuthProvider()).catch((e) => {
      if (e.code === "auth/popup-closed-by-user" || e.code === "auth/cancelled-popup-request") return;
      setErr(e.code === "auth/unauthorized-domain"
        ? "This website address is not authorised in Firebase yet (Authentication, Settings, Authorized domains)."
        : e.code === "auth/popup-blocked"
        ? "Your browser blocked the sign-in pop-up. Allow pop-ups for this site and try again."
        : "Sign-in failed. Please try again.");
    });
  };

  const email = user?.email?.toLowerCase();
  const ok = !!user && USERS.some((u) => u.email === email);

  if (user === undefined) return <div className="gate"><p className="gm">Loading…</p></div>;
  if (!ok) {
    return (
      <div className="gate">
        <div className="gbox">
          <img src={logo} alt="Arbee Jets" onError={(e) => (e.target.style.display = "none")} />
          <h1>{user ? "No access" : "Charter quote desk"}</h1>
          <p>{user ? `${user.email} is not on the team list.` : "Private area for the Arbee Jets team."}</p>
          {user
            ? <button className="gbtn" onClick={() => signOut(auth)}>Sign out</button>
            : <button className="gbtn" onClick={signIn}>Sign in with Google</button>}
          {err && <p className="gerr">{err}</p>}
        </div>
      </div>
    );
  }
  return (
    <>
      {children}
      <div className="gbar">{user.email}<button onClick={() => signOut(auth)}>Sign out</button></div>
    </>
  );
}
