import React from 'react';
import { ScrollViewStyleReset } from 'expo-router/html';

export default function RootHtml({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover"
        />
        <meta name="theme-color" content="#000000" />
        <title>Pochette — Precision Personal Finance</title>
        <ScrollViewStyleReset />
        <style
          dangerouslySetInnerHTML={{
            __html: `
              html, body, #root {
                height: 100%;
                margin: 0;
                padding: 0;
                overflow: hidden;
                overscroll-behavior-x: none;
                background-color: #000000;
                -webkit-font-smoothing: antialiased;
                -moz-osx-font-smoothing: grayscale;
              }
              @media (prefers-color-scheme: light) {
                html, body, #root {
                  background-color: #FFFFFF;
                }
              }
              [role="button"], [role="tab"], [role="link"] {
                cursor: pointer;
              }
              :focus-visible {
                outline: 2px solid #34C796;
                outline-offset: 2px;
                border-radius: 6px;
              }
              input:focus-visible, textarea:focus-visible {
                outline: none;
              }
              ::-webkit-scrollbar {
                width: 8px;
                height: 8px;
              }
              ::-webkit-scrollbar-track {
                background: transparent;
              }
              ::-webkit-scrollbar-thumb {
                background: rgba(128, 128, 140, 0.28);
                border-radius: 999px;
              }
              ::-webkit-scrollbar-thumb:hover {
                background: rgba(128, 128, 140, 0.45);
              }
            `,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
