import { motion } from "framer-motion";

// Bank names are shown as text. The earlier logo files were generated images
// with misspelled bank names (for example "Bank Hapoalm"), not the banks' real
// logos, so they are not used. Use a real logo only with the bank's permission.
// The heading names the banks as facts. It does not promise offers from all of them (#13).
const banks = [
  { name: "בנק הפועלים" },
  { name: "בנק לאומי" },
  { name: "בנק דיסקונט" },
  { name: "בנק מזרחי טפחות" },
  { name: "הבנק הבינלאומי" },
];

export default function BankLogosSection() {
  return (
    <section className="py-12 md:py-16 bg-muted/30 border-b border-border">
      <div className="container">
        <motion.p
          className="text-center text-sm font-medium text-muted-foreground mb-8"
          initial={{ opacity: 0 }}
          whileInView={{ opacity: 1 }}
          viewport={{ once: true }}
        >
          הבנקים העיקריים שמעניקים משכנתאות בישראל
        </motion.p>

        <motion.div
          className="flex flex-wrap items-center justify-center gap-6 md:gap-10 max-w-4xl mx-auto"
          initial={{ opacity: 0, y: 15 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5 }}
        >
          {banks.map((bank, i) => (
            <motion.div
              key={bank.name}
              className="flex items-center justify-center h-14 px-4 rounded-full border border-border bg-background transition-all duration-300"
              initial={{ opacity: 0, scale: 0.9 }}
              whileInView={{ opacity: 1, scale: 1 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.07 }}
            >
              <span className="text-base md:text-lg font-bold text-foreground whitespace-nowrap">
                {bank.name}
              </span>
            </motion.div>
          ))}
        </motion.div>
      </div>
    </section>
  );
}