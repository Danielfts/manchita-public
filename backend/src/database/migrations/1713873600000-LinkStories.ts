import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

/**
 * Migration to link Story 1 and Story 2 into unified games:
 * - Remove the 'story' column from 'game' table
 * - Add 'unlocked_story2_at' column to track when Story 2 was unlocked
 * - Story chapters are now indexed 1-20 (1-10 for Story 1, 11-20 for Story 2)
 */
export class LinkStories1713873600000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    // Add the unlockedStory2At column (nullable, null means Story 2 is locked)
    await queryRunner.addColumn(
      'game',
      new TableColumn({
        name: 'unlocked_story2_at',
        type: 'timestamp without time zone',
        isNullable: true,
        default: null,
      }),
    );

    // Remove the story column from game table
    // Games now implicitly contain both Story 1 (chapters 1-10) and Story 2 (chapters 11-20)
    await queryRunner.dropColumn('game', 'story');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Rollback: restore story column with default value 1
    await queryRunner.addColumn(
      'game',
      new TableColumn({
        name: 'story',
        type: 'smallint',
        default: 1,
        isNullable: false,
      }),
    );

    // Remove the unlockedStory2At column
    await queryRunner.dropColumn('game', 'unlocked_story2_at');
  }
}
