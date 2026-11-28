// Edge-safe Auth.js settings, shared by the full auth setup (src/auth/index.js)
// and the middleware (src/middleware.js).
// Middleware runs on the Edge runtime, which can't load Mongoose or bcrypt, so
// nothing here may import the database. The middleware only needs to read the
// signed session cookie (JWT), which this is enough for.
const authConfig = {
  session: { strategy: "jwt" },
  pages: { signIn: "/accounts/signIn" },
  providers: [], // the real providers are added in src/auth/index.js
};

export default authConfig;
