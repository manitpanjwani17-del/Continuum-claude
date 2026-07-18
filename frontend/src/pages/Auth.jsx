import React from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Nav } from "@/components/continuum/Nav";
import { SplitHeadline } from "@/components/continuum/Headline";
import { GoogleSignInButton } from "@/components/continuum/GoogleSignInButton";

// Auth is Google-only now. Both /login and /signup share this shell.
const AuthShell = ({ mode }) => {
  const nav = useNavigate();
  const [sp] = useSearchParams();
  return (
    <div className="min-h-screen">
      <Nav />
      <div className="max-w-md mx-auto px-6 py-24">
        <SplitHeadline
          eyebrow={mode === "login" ? "Return" : "Enter"}
          boldPart={mode === "login" ? "Sign in" : <>Create your</>}
          italicPart={mode === "login" ? undefined : "account."}
          testId={`${mode}-headline`}
        />
        <p className="mt-6 text-body">
          {mode === "login"
            ? "Return to your recap library."
            : <>Two free session previews included. <span className="text-white font-semibold">No card, no email/password to remember.</span></>}
        </p>
        <div className="mt-10 space-y-4">
          <GoogleSignInButton
            label={mode === "login" ? "Sign in with Google" : "Sign up with Google"}
            testId={`${mode}-google`}
          />
          <p className="tracked-label text-muted2 text-center pt-2">
            Continuum uses Google sign-in only. One click, and your recap library is tied to your account.
          </p>
        </div>
        <div className="mt-10 text-center text-sm text-muted2">
          {mode === "login" ? (
            <>Never used Continuum? <Link to="/signup" className="accent hover:underline">Create account</Link></>
          ) : (
            <>Already have one? <Link to="/login" className="accent hover:underline">Sign in</Link></>
          )}
        </div>
      </div>
    </div>
  );
};

export const Login = () => <AuthShell mode="login" />;
export const Signup = () => <AuthShell mode="signup" />;
