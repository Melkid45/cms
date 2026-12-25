"use client";
import { useEffect } from "react";
import { setCurrentSite } from "@/lib/builder/site-client";

// A pressed notification of the phone app lands here: chooses the website, then opens the screen.
// The screen itself checks the sign-in and the access.
export default function OpenPage() {
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const site = params.get("site") || "";
    const to = params.get("to") || "";
    if (/^[\w-]{1,40}$/.test(site)) setCurrentSite(site);
    location.replace(/^\/dashboard(?:[/?#]|$)/.test(to) ? to : "/dashboard");
  }, []);
  return null;
}
