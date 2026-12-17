import { ScreenLoader } from "@/components/ui/ScreenLoader";
import { LoaderTransition } from "@/components/ui/ViewTransitions";

export default function DashboardLoading() {
  return (
    <LoaderTransition>
      <div className="fixed inset-0 z-[100] bg-[#F8FAFC]/82 dark:bg-[#0C1014]/92 backdrop-blur-md flex flex-col items-center justify-center">
        <ScreenLoader variant="dashboard" />
      </div>
    </LoaderTransition>
  );
}
