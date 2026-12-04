import SiteLayout from "@/components/layout/SiteLayout";
import HomePage from "@/pages/HomePage";
import { Route, Routes } from "react-router-dom";

export default function App() {
  return (
    <Routes>
      <Route element={<SiteLayout />}>
        <Route path="/" element={<HomePage />} />
      </Route>
    </Routes>
  );
}
