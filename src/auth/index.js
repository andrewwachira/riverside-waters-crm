import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import db from "@/lib/db";
import User from "@/lib/db/models/User";
import bcrypt from "bcryptjs";
import CryptoJS from "crypto-js";
import { CredentialsSignin } from "@auth/core/errors";
import Google from "next-auth/providers/google";
import System from "@/lib/db/models/System";
import authConfig from "@/auth/config";

class CustomError extends CredentialsSignin {
    code = "custom"
    constructor (message,errorOptions){
      super(message,errorOptions)
      this.message = message
    }
}

// Where rejected Google sign-ins are sent; the sign-in page turns `error` into a message
const googleError = (code) => `/accounts/signIn?error=${code}`;

const normalizeEmail = (email) => String(email ?? "").trim().toLowerCase();

// The admin fields carried in the session, built from the database record.
// Used for both email/password and Google sign-ins so the session always
// holds the real database _id (actions log activity against it).
function sessionFieldsFor(user){
    return {
        _id: user._id.toString(),
        name: user.name,
        email: user.email,
        image: user.image,
        isSuperAdmin: user.isSuperAdmin,
        isAuthenticated: user.isAuthenticated,
        createdAt: user.createdAt,
        phoneNumber: CryptoJS.AES.encrypt(JSON.stringify(user.phoneNumber),process.env.AUTH_SECRET).toString(),
        pwAt: user.passwordChangedAt ? new Date(user.passwordChangedAt).getTime() : 0,
    };
}

// How often a session is compared with the admin's database record. Between checks the signed
// cookie is trusted as it is; a check also happens straight away when the browser asks for an update.
const RECHECK_MS = 2 * 60 * 1000;

// Copy the fields the app reads from the session onto the token
function putOnToken(token, fields){
    token._id = fields._id;
    token.name = fields.name;
    token.email = fields.email;
    token.image = fields.image;
    token.isSuperAdmin = fields.isSuperAdmin;
    token.isAuthenticated = fields.isAuthenticated;
    token.phoneNumber = fields.phoneNumber;
    token.createdAt = fields.createdAt;
    token.pwAt = fields.pwAt;
    token.checkedAt = Date.now();
    return token;
}

export const { handlers, signIn, signOut, auth } = NextAuth({
  ...authConfig, // jwt sessions + sign-in page, shared with the middleware
  callbacks:{
    async signIn({account,profile}){
      if (account?.provider !== "google") return true;

      // Google sign-in is only for admins who already have an account
      const email = normalizeEmail(profile?.email);
      if(!email || profile?.email_verified === false){
          return googleError("GoogleNoEmail");
      }
      try {
          await db.connect();
          const [system, user] = await Promise.all([
              System.findOne({}).select("googleSignIn").lean(),
              User.findOne({email}),
          ]);
          // The Settings toggle is enforced here, not just by hiding the button
          if(!system?.googleSignIn){
              return googleError("GoogleDisabled");
          }
          if(!user){
              return googleError("GoogleNotRegistered");
          }
          // Google sends the photo as `picture`
          if(!user.image && profile.picture){
              await User.updateOne({_id:user._id},{image:profile.picture});
          }
          return true;
      } catch (error) {
          console.error("Google sign-in check failed:", error);
          return googleError("GoogleFailed");
      }
    },
    async jwt({token,user,account,trigger}){
        if(account?.provider === "google"){
            // `user` is Google's profile here, so load the admin's database record instead
            await db.connect();
            const dbUser = await User.findOne({email:normalizeEmail(token.email)});
            user = dbUser ? sessionFieldsFor(dbUser) : null;
        }
        if(user?._id) return putOnToken(token, user); // just signed in

        // An existing session: every few minutes (or when the browser asks for an update after
        // the admin edits their profile) compare it with the database. Nothing the browser sends
        // is copied onto the token; the database is the only source.
        if(!token?._id) return null;
        const due = trigger === "update" || !token.checkedAt || Date.now() - token.checkedAt > RECHECK_MS;
        if(!due) return token;
        try {
            await db.connect();
            const dbUser = await User.findById(token._id);
            if(!dbUser) return null; // the admin was removed: end the session
            const fields = sessionFieldsFor(dbUser);
            // The password was changed (from the profile or by an emailed reset link) after this
            // session began: end it. The device that made the change is given a new session.
            if(fields.pwAt > (token.pwAt || 0)) return null;
            return putOnToken(token, fields);
        } catch (error) {
            // Database unreachable: keep the session as it is and try again on the next request
            console.error("Session check failed:", error.message);
            return token;
        }
    },
    async session({token,session}){
        if(token?._id) session.user._id = token._id;
        if(token?.isSuperAdmin !== undefined) session.user.isSuperAdmin = token.isSuperAdmin;
        if(token?.isAuthenticated !== undefined) session.user.isAuthenticated = token.isAuthenticated;
        if(token?.image) session.user.image = token.image;
        if(token?.phoneNumber) session.user.phoneNumber = token.phoneNumber;
        if(token?.email) session.user.email = token.email;
        if(token?.createdAt) session.user.createdAt = token.createdAt;
        return session;
    }
  },
  providers: [
    Credentials({
        credentials: {
          email: {},
          password: {},
        },
        authorize: async (credentials) => {
            await db.connect();
            const user = await User.findOne({email:normalizeEmail(credentials.email)});
            if(!user){
                throw new CustomError("User with the provided email not found.");
            }
            if(!bcrypt.compareSync(String(credentials.password ?? ""),user.password)){
                throw new CustomError("Invalid Password");
            }
            return sessionFieldsFor(user);
        },
      }),
      Google
  ],
})
