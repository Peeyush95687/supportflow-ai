import { apiHandler, ok, parseJson } from "@/lib/api/handler";
import { getRequestMeta } from "@/lib/request-meta";
import { signupSchema } from "@/lib/validation/auth";
import { registerUser } from "@/services/user.service";

/** POST /api/register — create an account. Sign-in happens separately via Auth.js. */
export const POST = apiHandler(async (request) => {
  const input = await parseJson(request, signupSchema);
  const { ipAddress } = await getRequestMeta();
  const user = await registerUser(input, ipAddress);
  return ok(user, { status: 201 });
});
