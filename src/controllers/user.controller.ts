import type { IUserService } from "../services/user.service.js";

export class UserController {
  constructor(private readonly userService: IUserService) { }
}
