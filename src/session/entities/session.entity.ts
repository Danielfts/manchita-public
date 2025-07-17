import { BaseTimestampsEntity } from 'src/shared';
import { Column, Entity, Index } from 'typeorm';

@Entity()
export class Session extends BaseTimestampsEntity {
  @Index()
  @Column({ type: 'uuid' })
  userId!: string;

  @Column({ type: 'varchar', length: 255 })
  ldapUsername!: string;

  @Column({ type: 'varchar', length: 255 })
  givenName!: string;

  @Column({ type: 'varchar', length: 255 })
  lastName!: string;

  @Column({ type: 'bigint' })
  totalActiveSeconds!: string;
}
