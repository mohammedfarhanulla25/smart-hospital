import { AnimatePresence, motion, MotionConfig } from "framer-motion";
import { useHospitalStore } from "@/store/useHospitalStore";
import { hasCriticalPressure } from "@/store/selectors";
import { useAppEffects, useSimulationEngine } from "@/hooks/useAppEngine";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Backdrop } from "@/components/background/Backdrop";
import { AppShell } from "@/components/layout/AppShell";
import { LandingPage } from "@/components/landing/LandingPage";
import { PatientDrawer } from "@/components/patient/PatientDrawer";
import { Toasts } from "@/components/alerts/Toasts";
import { ChatWidget } from "@/components/chat/ChatWidget";
import { DemoController } from "@/components/demo/DemoController";
import { useReducedMotion } from "@/components/ui/motion";

export default function App() {
  useSimulationEngine();
  useAppEffects();
  const page = useHospitalStore((s) => s.page);
  const critical = useHospitalStore(hasCriticalPressure);
  const reduced = useReducedMotion();

  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion={reduced ? "always" : "user"}>
        <Backdrop critical={critical} />
        <AnimatePresence mode="wait">
          {page === "landing" ? (
            <motion.div key="landing" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, scale: 0.98, filter: "blur(8px)" }} transition={{ duration: 0.35 }}>
              <LandingPage />
            </motion.div>
          ) : (
            <motion.div key="app" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}>
              <AppShell />
            </motion.div>
          )}
        </AnimatePresence>
        <PatientDrawer />
        <Toasts />
        <DemoController />
        <ChatWidget />
      </MotionConfig>
    </ErrorBoundary>
  );
}
