
import {
    createUserWithEmailAndPassword,
    EmailAuthProvider,
    reauthenticateWithCredential,
    signInWithEmailAndPassword,
    signOut,
    updateProfile,
} from "firebase/auth";

import {
    doc,
    serverTimestamp,
    setDoc,
} from "firebase/firestore";

import { LEGAL_VERSION } from "../constants/legal";
import { requestAccountDeletion } from "./api";
import { clearCommunityGroups } from "./communityGroupService";
import { auth, db } from "./firebase";

// Register a new user
export async function registerWithEmail(
  fullName: string,
  email: string,
  password: string,
  homeAddress: string
) {
  const trimmedName = fullName.trim();
  const trimmedEmail = email.trim().toLowerCase();
  const trimmedAddress = homeAddress.trim();

  // 1. Create the account in Firebase Authentication
  const userCredential = await createUserWithEmailAndPassword(
    auth,
    trimmedEmail,
    password
  );

  const user = userCredential.user;

  // 2. Save the user's name in Firebase Authentication
  await updateProfile(user, {
    displayName: trimmedName,
  });

  // 3. Create the user's profile document in Firestore
  const userRef = doc(db, "users", user.uid);

  await setDoc(userRef, {
    uid: user.uid,
    fullName: trimmedName,
    email: trimmedEmail,
    homeAddress: trimmedAddress,
    phoneNumber: "",
    bio: "",
    profilePictureUrl: null,
    // The user ticked "I agree" to this version of the terms and privacy policy.
    termsAcceptedAt: serverTimestamp(),
    termsVersion: LEGAL_VERSION,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  return user;
}

// Log in an existing user
export async function loginWithEmail(
  email: string,
  password: string
) {
  const userCredential = await signInWithEmailAndPassword(
    auth,
    email.trim(),
    password
  );

  return userCredential.user;
}

// Log out the current user
export async function logoutUser() {
  await signOut(auth);
}

// Permanently deletes the signed-in user's account. The password is checked
// again first, and the fresh sign-in lets the server accept the request.
export async function deleteAccount(password: string) {
  const user = auth.currentUser;
  if (!user?.email) {
    throw new Error("You must be signed in to delete your account.");
  }

  await reauthenticateWithCredential(
    user,
    EmailAuthProvider.credential(user.email, password)
  );
  // Make sure the token sent to the server carries the new sign-in time.
  await user.getIdToken(true);
  await requestAccountDeletion();

  const userId = user.uid;
  await clearCommunityGroups(userId).catch(() => undefined);
  // The account no longer exists; this clears the session on this device.
  await signOut(auth).catch(() => undefined);
}
