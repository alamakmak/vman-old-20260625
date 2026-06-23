import {
  createBrowserRouter,
  Navigate,
  RouterProvider,
} from "react-router-dom";
import { AppShell } from "@/app/AppShell";
import { OverviewPage } from "@/pages/OverviewPage";
import { LoginPage, SetupPage } from "@/pages/AuthPages";
import { NotFoundPage, RouteErrorPage } from "@/pages/ErrorPages";

const router = createBrowserRouter([
  {
    path: "/login",
    element: <LoginPage />,
    errorElement: <RouteErrorPage />,
  },
  {
    path: "/setup",
    element: <SetupPage />,
    errorElement: <RouteErrorPage />,
  },
  {
    path: "/",
    element: <AppShell />,
    errorElement: <RouteErrorPage />,
    children: [
      { index: true, element: <OverviewPage /> },
      { path: "hosts", element: <OverviewPage /> },
      { path: "jobs", element: <OverviewPage /> },
      { path: "recipes", element: <OverviewPage /> },
      { path: "logs", element: <OverviewPage /> },
      { path: "audit", element: <OverviewPage /> },
      { path: "terminal", element: <OverviewPage /> },
      { path: "settings", element: <OverviewPage /> },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
  { path: "*", element: <Navigate to="/" replace /> },
]);

export function App() {
  return <RouterProvider router={router} />;
}
