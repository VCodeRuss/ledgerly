import {describe, expect, it} from "vitest";
import {errorCopy, userErrorMessage} from "../lib/ui/error-messages";

describe("safe error presentation", () => {
  it.each([[401,"signIn"],[403,"permission"],[422,"validation"],[404,"notFound"],[409,"conflict"],[503,"network"]] as const)("maps status %s without exposing the body", (status, key) => {
    expect(userErrorMessage({status,message:"private data /api/v1/accounts/123",fields:{token:"secret"}})).toBe(errorCopy[key]);
  });
  it("maps connection errors using their fixed code", () => {
    expect(userErrorMessage({code:"expired",message:"secret"})).toContain("session expired");
  });
  it("maps network errors and handles unknown values", () => {
    expect(userErrorMessage(new TypeError("private URL"))).toBe(errorCopy.network);
    expect(userErrorMessage(null)).toBe(errorCopy.unknown);
    expect(userErrorMessage("secret")).toBe(errorCopy.unknown);
  });
  it("warns about unconfirmed writes, including failed read-back", () => {
    for(const e of [new TypeError("private URL"), {status:500}, {status:404}, new Error("unknown body"), null]) expect(userErrorMessage(e,"write")).toBe(errorCopy.uncertainWrite);
    expect(userErrorMessage({status:422},"write")).toContain("Check your existing records before retrying");
  });
  it("keeps pre-write conflict and safety information", () => {
    expect(userErrorMessage(new Error("This goal changed while editing. Close and reopen the editor."),"write")).toBe(errorCopy.conflict);
    expect(userErrorMessage(new Error("The primary or last enabled currency cannot be disabled."),"write")).toContain("cannot be disabled");
  });
  it("preserves important goal validation and warns about an already created goal without exposing its ID", () => {
    expect(userErrorMessage(new Error("Target cannot be below the saved amount. Remove money first."),"write")).toContain("Remove money first");
    const message = userErrorMessage(new Error("Firefly III created goal #42 in EUR, not USD. Close and refresh the goals list before retrying."),"write");
    expect(message).toContain("Do not create a duplicate");
    expect(message).not.toContain("#42");
  });
  it("does not treat arbitrary strings or remote fields as trusted copy", () => {
    expect(userErrorMessage(new Error("secret token abc /api/v1"),"write")).not.toContain("secret");
    expect(userErrorMessage({status:422,message:"token abc"})).not.toContain("token abc");
  });
});
