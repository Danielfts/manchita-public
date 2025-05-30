import { BaseTimestampsEntity } from 'src/shared';
import { Column, Entity } from 'typeorm';

@Entity()
export class User extends BaseTimestampsEntity {
  @Column({ type: 'varchar', length: 255 })
  ldapUsername!: string;

  @Column({ type: 'varchar', length: 255 })
  givenName!: string;

  @Column({ type: 'varchar', length: 255 })
  lastName!: string;

  @Column({ type: 'varchar', length: 511 })
  password!: string;
}
