import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Role } from '../auth/roles.enum';
import { User, UserDocument } from './schemas/user.schema';

@Injectable()
export class UsersService {
  constructor(@InjectModel(User.name) private userModel: Model<UserDocument>) {
    void this.userModel.collection.dropIndex('phone_1').catch(() => undefined);
  }

  findByEmail(email: string) {
    return this.userModel.findOne({ email: email.toLowerCase() }).exec();
  }

  findById(id: string) {
    return this.userModel.findById(id).exec();
  }

  async listByRole(
    role?: Role | Role[],
  ): Promise<Array<{ email: string; role: Role }>> {
    const roles = Array.isArray(role)
      ? role
      : role
      ? [role]
      : undefined;
    const filter = roles ? { role: { $in: roles } } : {};
    const result = await this.userModel
      .find(filter)
      .select('email role')
      .lean<{ email: string; role: Role }>()
      .exec();
    if (!result) {
      return [];
    }
    return Array.isArray(result) ? result : [result];
  }

  create(user: Partial<User>) {
    const payload = {
      ...user,
      email: user.email?.toLowerCase(),
      role: user.role ?? Role.SMA,
    };
    return this.userModel.create(payload);
  }

  save(user: UserDocument) {
    return user.save();
  }
}
