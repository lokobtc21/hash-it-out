import { BitcoinMark } from "./BitcoinMark";

export function LoadingScreen() {
  return (
    <div className="fixed inset-0 flex items-center justify-center bg-bg-base">
      <BitcoinMark className="w-12 h-12" spinning />
    </div>
  );
}
