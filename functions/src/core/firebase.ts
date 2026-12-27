import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";

initializeApp();

export const db = getFirestore();
export const auth = getAuth();
/** 서버가 저장하는 순간의 시각 */
export const serverNow = () => FieldValue.serverTimestamp();
