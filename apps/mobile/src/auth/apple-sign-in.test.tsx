import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { renderHook } from "@testing-library/react-native";
import { takeSignUpName } from "@kineo/shared";
import { useAppleSignIn } from "./apple-sign-in";

type SignUpLike = {
  id: string | null;
  status: string | null;
  missingFields: string[];
  firstName: string | null;
  lastName: string | null;
  createdSessionId: string | null;
};

type FlowResult = {
  createdSessionId: string | null;
  setActive?: (params: { session: string }) => Promise<void>;
  signUp?: SignUpLike;
  signIn?: { id: string | null };
};

const mockStart = jest.fn<() => Promise<FlowResult>>();
const mockSetActive = jest.fn<(params: { session: string }) => Promise<void>>();
const mockClient = {
  signUp: { id: null as string | null },
  signIn: { id: null as string | null },
};

jest.mock("@clerk/expo/apple", () => ({
  useSignInWithApple: () => ({ startAppleAuthenticationFlow: mockStart }),
}));
jest.mock("@clerk/expo", () => ({ useClerk: () => ({ client: mockClient }) }));

const signUp = (changes: Partial<SignUpLike>): SignUpLike => ({
  id: "sua_new",
  status: "complete",
  missingFields: [],
  firstName: "Dana",
  lastName: "Example",
  createdSessionId: "sess_1",
  ...changes,
});

async function start() {
  const { result } = await renderHook(() => useAppleSignIn());
  return result.current;
}

beforeEach(() => {
  jest.clearAllMocks();
  takeSignUpName();
  mockClient.signUp.id = "sua_old";
  mockClient.signIn.id = "sia_old";
  mockSetActive.mockResolvedValue();
});

describe("useAppleSignIn", () => {
  it("signs an existing account in and makes its session active", async () => {
    mockStart.mockResolvedValue({
      createdSessionId: "sess_1",
      setActive: mockSetActive,
      signUp: signUp({ id: "sua_old", status: null, createdSessionId: null }),
    });
    const apple = await start();
    expect(await apple.start()).toBe("signed-in");
    expect(mockSetActive).toHaveBeenCalledWith({ session: "sess_1" });
    expect(takeSignUpName()).toBeNull();
  });

  it("keeps a new account's name from Apple for Your profile", async () => {
    mockStart.mockResolvedValue({
      createdSessionId: "sess_1",
      setActive: mockSetActive,
      signUp: signUp({}),
    });
    const apple = await start();
    expect(await apple.start()).toBe("signed-in");
    expect(takeSignUpName()).toBe("Dana Example");
  });

  it("reports a new account waiting on the Terms", async () => {
    mockStart.mockResolvedValue({
      createdSessionId: null,
      setActive: mockSetActive,
      signUp: signUp({
        status: "missing_requirements",
        missingFields: ["legal_accepted"],
        createdSessionId: null,
      }),
    });
    const apple = await start();
    expect(await apple.start()).toBe("needs-terms");
    expect(mockSetActive).not.toHaveBeenCalled();
  });

  it("treats a closed Apple sheet as cancelled, even with an older sign-up waiting", async () => {
    mockStart.mockResolvedValue({
      createdSessionId: null,
      setActive: mockSetActive,
      signUp: signUp({
        id: "sua_old",
        status: "missing_requirements",
        missingFields: ["legal_accepted"],
        createdSessionId: null,
      }),
    });
    const apple = await start();
    expect(await apple.start()).toBe("cancelled");
  });

  it("reports a new account that needs more than the Terms as incomplete", async () => {
    mockStart.mockResolvedValue({
      createdSessionId: null,
      setActive: mockSetActive,
      signUp: signUp({
        status: "missing_requirements",
        missingFields: ["email_address"],
        createdSessionId: null,
      }),
    });
    const apple = await start();
    expect(await apple.start()).toBe("incomplete");
  });

  it("reports a sign-in that Apple started but Clerk didn't finish as incomplete", async () => {
    mockStart.mockResolvedValue({
      createdSessionId: null,
      setActive: mockSetActive,
      signIn: { id: "sia_new" },
      signUp: signUp({ id: "sua_old", status: null, createdSessionId: null }),
    });
    const apple = await start();
    expect(await apple.start()).toBe("incomplete");
  });
});
