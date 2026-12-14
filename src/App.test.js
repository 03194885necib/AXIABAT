
import React from "react";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import App from "./App";

test("affiche la page de connexion AXIABAT", async () => {
  render(
    <MemoryRouter initialEntries={["/login"]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>
  );

  expect(
    await screen.findByRole("heading", { name: "Connexion" })
  ).toBeInTheDocument();

  expect(
    screen.getByRole("button", { name: "Se connecter" })
  ).toBeInTheDocument();
});
