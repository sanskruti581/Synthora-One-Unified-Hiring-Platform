import { Github, Linkedin, Mail, Twitter } from "lucide-react";
import { Link } from "react-router-dom";
import logo from "../../images/logo.png";

const footerLinks = [
  { label: "Solutions", href: "#solutions" },
  { label: "Features", href: "#features" },
  { label: "How It Works", href: "#how-it-works" },
  { label: "Assessment Types", href: "#assessment-types" },
];

export default function Footer() {
  return (
    <footer className="bg-transparent px-5 pb-8 sm:px-8 lg:px-16 xl:px-[140px]">
      <div className="mx-auto max-w-[1440px] rounded-xl border border-synthora-border bg-white p-6 shadow-[0_18px_50px_rgba(15,23,42,.05)] sm:p-8 lg:p-12">
        <div>
            <Link to="/" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} className="inline-flex items-center gap-3" aria-label="SynthoraOne home">
              <img src={logo} alt="" className="h-11 w-11" loading="lazy" />
              <span className="text-2xl font-bold text-synthora-text">SynthoraOne</span>
            </Link>
            <p className="mt-5 max-w-xl text-base font-normal leading-7 text-synthora-muted">
              Premium AI recruitment automation for teams that need faster screening, consistent interviews, and
              trustworthy shortlists.
            </p>
        </div>

        <div className="mt-10 flex flex-col gap-6 border-t border-synthora-border pt-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-x-6 gap-y-3">
            {footerLinks.map((link) => (
              <a
                key={link.label}
                href={link.href}
                className="text-sm font-semibold text-synthora-text transition hover:text-synthora-cyan"
              >
                {link.label}
              </a>
            ))}
          </div>
          <div className="flex items-center gap-3">
            {[Mail, Linkedin, Twitter, Github].map((Icon, index) => (
              <a
                key={index}
                href="#solutions"
                aria-label="Synthora.AI social link"
                className="grid h-10 w-10 place-items-center rounded-full border border-synthora-border bg-white text-synthora-muted transition hover:border-synthora-cyan hover:text-synthora-cyan"
              >
                <Icon className="h-4 w-4" />
              </a>
            ))}
          </div>
        </div>

        <p className="mt-6 rounded-xl bg-synthora-surface px-4 py-3 text-sm text-synthora-muted">
          © 2026 Synthora.AI. All rights reserved.
        </p>
      </div>
    </footer>
  );
}
