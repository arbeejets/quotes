import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { FIREBASE } from "./config.js";

const app = getApps().length ? getApp() : initializeApp(FIREBASE);

export const auth = getAuth(app);
export const db = getFirestore(app);
