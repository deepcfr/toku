import SiteLayout from "@/components/layout/SiteLayout";
import { Route, Routes } from "react-router-dom";

export default function App() {
  return (
    <Routes>
      <Route element={<SiteLayout />}>
        <Route path="/" element={null} />
      </Route>
    </Routes>
  );
}
