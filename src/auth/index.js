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
    };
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
    async jwt({token,user,account}){
        if(account?.provider === "google"){
            // `user` is Google's profile here, so load the admin's database record instead
            await db.connect();
            const dbUser = await User.findOne({email:normalizeEmail(token.email)});
            if(dbUser) user = sessionFieldsFor(dbUser);
        }
        if(user?._id) token._id = user._id;
        if(user?.isSuperAdmin !== undefined) token.isSuperAdmin = user.isSuperAdmin;
        if(user?.isAuthenticated !== undefined) token.isAuthenticated = user.isAuthenticated;
        if(user?.image) token.image = user.image;
        if(user?.phoneNumber) token.phoneNumber = user.phoneNumber;
        if(user?.email) token.email = user.email;
        if(user?.name) token.name = user.name;
        if(user?.createdAt) token.createdAt = user.createdAt;
        return token;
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
