import type { IUserRepository } from "../repositories/user.repository.js";

export interface IUserService { }

export class UserService implements IUserService {
  constructor(private readonly userRepo: IUserRepository) { }
}
