import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('chat_reports')
@Index(['targetUserId', 'createdAt'])
export class ChatReportEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  reporterId: string;

  @Column('uuid')
  targetUserId: string;

  @Column({ type: 'varchar', length: 6 })
  lobbyCode: string;

  @Column({ type: 'varchar', length: 32 })
  reason: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  messageExcerpt: string | null;

  @CreateDateColumn()
  createdAt: Date;
}
