import {
  BadRequestException,
  Controller,
  Get,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Role } from '../auth/roles.enum';
import { UsersService } from './users.service';

const VISIBILITY_ROLES = [Role.SMA, Role.LEGAL_RECEIVER];

@ApiTags('users')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  async list(@Query('role') role?: string) {
    const normalizedRole = role
      ? role.toUpperCase().replace(/[\s-]+/g, '_')
      : undefined;
    if (normalizedRole && !VISIBILITY_ROLES.includes(normalizedRole as Role)) {
      throw new BadRequestException('Role not allowed for this endpoint');
    }
    const requestedRoles = normalizedRole
      ? ([normalizedRole as Role] as Role[])
      : VISIBILITY_ROLES;
    const users = await this.usersService.listByRole(requestedRoles);
    return users.map((user) => ({
      email: user.email,
      role: user.role,
    }));
  }
}
