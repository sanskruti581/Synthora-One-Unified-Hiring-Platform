import { CalendarCheck } from "lucide-react";
import { motion } from "framer-motion";
import heroImage from "../../images/home-hero.png";
import { Link } from "react-router-dom";

const fadeUp = {
  hidden: { opacity: 0, y: 24 },
  visible: { opacity: 1, y: 0 },
};

export default function Hero() {
  return (
    <section className="relative isolate flex min-h-[760px] items-center overflow-hidden bg-sky-50 pt-24 pb-16 md:min-h-[800px] md:pt-28" id="solutions">
      <img
        src={heroImage}
        alt="Recruitment professional using Synthora.AI"
        className="absolute inset-y-0 right-0 -z-20 h-full w-[96%] object-contain object-right md:w-[78%]"
        fetchPriority="high"
      />
      <div className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(90deg,#eff6ff_0%,rgba(239,246,255,.96)_30%,rgba(239,246,255,.5)_47%,rgba(239,246,255,0)_66%)]" />
      <div className="mx-auto w-full max-w-7xl px-6">
        <motion.div
          initial="hidden"
          animate="visible"
          transition={{ staggerChildren: 0.1 }}
          className="flex max-w-2xl flex-col justify-center"
        >
          <motion.div
            variants={fadeUp}
            className="mb-6 inline-flex w-fit items-center gap-2 rounded-full border border-synthora-border bg-white px-4 py-2.5 text-xs font-extrabold uppercase text-synthora-cyan shadow-[0_12px_30px_rgba(0,163,255,.08)]"
          >
            <CalendarCheck className="h-4 w-4" />
            AI-Powered Recruitment Platform
          </motion.div>

          <motion.h1
            variants={fadeUp}
            className="mb-6 max-w-2xl text-4xl font-extrabold leading-[1.1] tracking-tight text-synthora-text sm:text-6xl lg:text-7xl"
          >
            Hire Smarter. <span className="text-synthora-blue">Interview Faster.</span> Choose With Confidence.
          </motion.h1>

          <motion.p variants={fadeUp} className="mb-8 max-w-xl text-lg leading-relaxed text-synthora-muted sm:text-xl">
            Synthora.AI streamlines aptitude tests, technical interviews, coding rounds, and HR conversations so teams can identify stronger candidates with clarity and speed.
          </motion.p>

          <motion.div variants={fadeUp} className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <Link
              to="/company/register"
              className="inline-flex items-center justify-center rounded-xl bg-synthora-blue px-6 py-3 font-medium text-white shadow-[0_14px_30px_rgba(37,99,235,.24)] transition hover:bg-synthora-blue-hover"
            >
              Register Company
            </Link>
            <Link
              to="/login"
              className="inline-flex items-center justify-center rounded-xl border border-synthora-border bg-white px-6 py-3 font-medium text-synthora-text transition hover:border-synthora-cyan hover:text-synthora-blue sm:ml-4"
            >
              Login
            </Link>
          </motion.div>
        </motion.div>
      </div>
    </section>
  );
}
