import { useRouteError, isRouteErrorResponse, Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export function NotFoundPage() {
  return (
    <div className="grid min-h-[60vh] place-items-center">
      <Card className="w-full max-w-md text-center">
        <CardHeader>
          <CardTitle>404 — Page not found</CardTitle>
          <CardDescription>
            The page you are looking for does not exist yet.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Link to="/">
            <Button type="button">Back to dashboard</Button>
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}

export function RouteErrorPage() {
  const error = useRouteError();
  let title = "Something went wrong";
  let message = "An unexpected error occurred while rendering this page.";

  if (isRouteErrorResponse(error)) {
    title = `${error.status} ${error.statusText}`;
    message =
      typeof error.data === "string"
        ? error.data
        : "The route returned an error response.";
  } else if (error instanceof Error) {
    message = error.message;
  }

  return (
    <div className="grid min-h-[60vh] place-items-center">
      <Card className="w-full max-w-lg text-center">
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{message}</CardDescription>
        </CardHeader>
        <CardContent>
          <Link to="/">
            <Button type="button">Back to dashboard</Button>
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
