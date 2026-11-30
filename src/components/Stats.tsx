import { motion } from "framer-motion";

const problemItems = [
  { metric: "8 seconds:", text: "Average time spent reading a resume." },
  { metric: "65%:", text: "Sourcing calls scheduled but never answered (candidate ghosting)." },
  { metric: "40+ hours:", text: "Average screening time spent per role per recruiter." },
  { metric: "3 months:", text: 'The standard "time to hire" cycle.' },
  { metric: "Inconsistent:", text: "Standard interview questions can make candidate comparisons difficult." },
];

const solutionItems = [
  { metric: "100%:", text: "Transparent, consistent evaluation for every candidate." },
  { metric: "24/7:", text: "Scheduling and interviewing availability." },
  { metric: "50+:", text: "Signals generated on every candidate profile." },
  { metric: "11 days:", text: "Average time to shortlist your ideal candidates." },
  { metric: "98.6%:", text: "Validated evaluation accuracy for objective decision making." },
];

function ItemList({ items }: { items: typeof problemItems }) {
  return (
    <ul className="mt-8 space-y-4">
      {items.map(({ metric, text }) => (
        <li key={metric} className="flex items-start gap-3 text-base leading-7 text-slate-600">
          <span aria-hidden="true" className="mt-[11px] h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400" />
          <span><strong className="font-semibold text-slate-800">{metric}</strong> {text}</span>
        </li>
      ))}
    </ul>
  );
}

export default function Stats() {
  return (
    <section className="relative z-20 bg-gradient-to-b from-blue-50/80 via-white/80 to-sky-50/70 px-5 py-20 sm:px-8 lg:px-16 xl:px-[140px]">
      <div className="mx-auto max-w-[1440px]">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.35 }}
          transition={{ duration: 0.6 }}
          className="mx-auto max-w-3xl text-center"
        >
          <h2 className="text-balance text-4xl font-semibold leading-tight tracking-tight text-slate-900 sm:text-5xl lg:text-[56px]">
            A more consistent way to manage hiring.
          </h2>
          <p className="mx-auto mt-5 max-w-2xl text-base leading-7 text-slate-600 sm:text-lg">
            Keep candidate information, assessments, and interview outcomes organized in one clear workflow.
          </p>
        </motion.div>

        <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-2">
          <motion.article
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.55 }}
            className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
          >
            <p className="text-xs font-semibold uppercase tracking-[.14em] text-slate-500">Common challenges</p>
            <h3 className="mt-3 text-2xl font-semibold text-slate-900 sm:text-3xl">Traditional screening</h3>
            <ItemList items={problemItems} />
          </motion.article>

          <motion.article
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.55, delay: 0.08 }}
            className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
          >
            <p className="text-xs font-semibold uppercase tracking-[.14em] text-slate-500">Synthora platform</p>
            <h3 className="mt-3 text-2xl font-semibold text-slate-900 sm:text-3xl">A connected workflow</h3>
            <ItemList items={solutionItems} />
          </motion.article>
        </div>
      </div>
    </section>
  );
}
