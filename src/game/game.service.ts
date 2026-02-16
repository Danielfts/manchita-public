import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CreateGameDto } from './dto/create-game.dto';
import { UpdateGameDto } from './dto/update-game.dto';
import { InjectRepository } from '@nestjs/typeorm';
import { Game } from './entities/game.entity';
import { Repository } from 'typeorm';
import { GameChat } from './entities/game-chat.entity';
import { LlmService } from 'src/llm/llm.service';
import { Chapter } from 'src/chapter/entities/chapter.entity';
import { finalize, tap } from 'rxjs';
import { Interaction } from 'src/chats/dto/interaction';
import { ReactionType } from 'src/chats/dto/reaction.dto';
import { GameChapterUnlocks } from './entities/game-chapter-unlocks';

@Injectable()
export class GameService {
  constructor(
    @InjectRepository(Game) private readonly gameRepository: Repository<Game>,
    @InjectRepository(GameChat)
    private readonly gamechatRepository: Repository<GameChat>,
    @InjectRepository(GameChapterUnlocks)
    private readonly gamechatunlocksRepository: Repository<GameChapterUnlocks>,
    private readonly llmService: LlmService,
  ) {}

  create(createGameDto: CreateGameDto, userId: string) {
    const { name, story } = createGameDto;
    const result = this.gameRepository.manager.transaction(async (manager) => {
      const savedGame = await manager.save(
        this.gameRepository.create({ name: name || undefined, userId, story }),
      );
      const chapters = (await manager.find(Chapter))
        .filter((item) => item.story === story)
        .sort((a, b) => a.index - b.index);
      const chatsToSave = [];
      for (let ch of chapters) {
        const chat = this.gamechatRepository.create({
          gameId: savedGame.id,
          chapterId: ch.id,
        });
        chatsToSave.push(chat);
      }
      const savedChats = await manager.save(chatsToSave);
      savedGame.chats = savedChats;

      savedGame.unlockedChapters = [];

      return savedGame;
    });
    return result;
  }

  async createChatInChapter(gameId: string, chapterId: string, doneBy: string) {
    const savedGame = await this.gameRepository.findOneOrFail({
      where: { id: gameId, userId: doneBy },
    });
    const chat = this.gamechatRepository.create({
      gameId: savedGame.id,
      chapterId: chapterId,
    });
    const savedChat = await this.gamechatRepository.save(chat);
    return savedChat;
  }

  async findChatInChapter(
    gameId: string,
    chapterId: string,
    chatId: string,
    doneBy: string,
  ) {
    const chat = await this.gamechatRepository.findOneOrFail({
      where: {
        chapterId,
        gameId,
        id: chatId,
      },
      relations: { game: true },
    });
    const ownerId = chat.game.userId;
    if (ownerId !== doneBy) throw new NotFoundException();
    return chat;
  }

  async findAll(userId: string) {
    const games = await this.gameRepository.find({
      where: { userId },
      order: { updatedAt: 'DESC' },
      relations: { chats: { chapter: true }, unlockedChapters: true },
    });
    for (const g of games) {
      g.chats.sort((a, b) => a.chapter.index - b.chapter.index);
    }
    return games;
  }

  findOne(id: number) {
    return `This action returns a #${id} game`;
  }

  async findChatsByChapter(gameId: string, chapterId: string, userId: string) {
    // TODO optimize sql query
    const game = await this.gameRepository.findOneOrFail({
      where: { userId, id: gameId },
      relations: { chats: true },
    });
    const chats = game.chats.filter((v) => v.chapterId === chapterId);
    return chats;
  }

  async update(id: string, updateGameDto: UpdateGameDto, userId: string) {
    let game = await this.gameRepository.findOneByOrFail({ id, userId });
    game = { ...game, ...updateGameDto };
    return await this.gameRepository.save(game);
  }

  async remove(id: string) {
    const value = await this.gameRepository.findOne({
      where: { id },
    });
    if (value) {
      return this.gameRepository.remove(value);
    } else {
      throw new NotFoundException();
    }
  }

  async prompt(gameChatId: string, message: string, doneBy: string) {
    const thread = await this.gamechatRepository.findOne({
      where: { id: gameChatId },
      relations: { game: { user: true }, chapter: true },
    });
    if (thread === null) {
      throw new NotFoundException();
    } else if (thread.game.userId !== doneBy) {
      throw new ForbiddenException();
    }
    const buffer: Interaction[] = [];
    const resume = thread.thread.some(
      (v) => v.type == 'ai' && v.name !== 'cutscene_message',
    );
    const responseObservable$ = (
      await this.llmService.invokeGamified(
        message,
        gameChatId,
        thread.chapter.index,
        thread.game.user.givenName,
        resume,
      )
    ).pipe(
      tap((value) => {
        buffer.push(value);
      }),
      finalize(() => void this.pushInteractions(gameChatId, buffer)),
    );
    return responseObservable$;
  }

  async pushInteractions(gameChatId: string, interactions: Interaction[]) {
    try {
      const thread = await this.gamechatRepository.findOneByOrFail({
        id: gameChatId,
      });
      const filteredInteractions = interactions.filter(
        (i) => i.type !== 'ai-chunk',
      );
      thread.thread.push(...filteredInteractions);
      await this.gamechatRepository.save(thread);
    } catch (error) {
      console.error(error);
    }
  }

  introLines = [
    '¡Bienvenido, viajero! Mi nombre es Manchita, y soy tu explorador experto en esta travesía que te llevará a consolidar el tema, la problemática y los objetivos de tu trabajo de grado. Antes de iniciar el camino, permíteme contarte un poco sobre quién soy y cómo te acompañaré.',
    'Imagínate un extenso territorio que representa tu trabajo de grado. Está lleno de valles de incógnitas, senderos de decisiones y presenta una frontera de objetivos por conquistar. Yo, Manchita, he recorrido estos parajes en muchas expediciones anteriores, ayudando a exploradores como tú a planear sus rutas de investigación y diseño.',
    'Mi misión en esta aventura inicial es la de:\n1. Ayudarte a definir el tema que deseas investigar o desarrollar.\n2. Apoyo en la búsqueda de la modalidad de trabajo de grado.\n3. Realizar una exploración previa para la elaboración de un borrador de anteproyecto de trabajo de grado. Con el material que construiremos en la Bitacora del explorador.',
    'Durante el trayecto, iremos pasando por distintos "juegos" o mini actividades, cada uno con su propia narrativa. Te plantearé preguntas, situaciones hipotéticas y, a veces, retos específicos que deberás superar para avanzar en tu expedición académica. Te invito a que te des tu tiempo y pienses las respuestas para que los resultados te resulten útiles, yo trabajo con la información que me das, por lo que entre más preciso seas, más preciso seré. Pero eso sí, aunque me caes bien, no te la pondré fácil, no pienses que soy malo, es por tu bien. En cada avance, según tu desempeño, te daré Mofids que te servirán comprar mejoras y los necesitarás para definir la problemática de tu proyecto de grado con mi versión de Manchita EXPRO.',
    'Ahora, a lo largo del camino:\n+ Te haré cuestionamientos que te ayuden a reflexionar y delimitar mejor tus ideas. En estos, cuando sean muchos, te pondré numeradores para que me relaciones tus preguntas con cada número.\n+ Te mostraré ejemplos o plantillas para que sepas cómo organizar tu información. Pídemelos cuando los necesites.\n+ Daré retroalimentación a tus respuestas, de modo que sepas cuándo vas por el camino correcto o cuándo es necesario ajustarlo.',
    'Te acompañaré hasta el punto en el que tengas una idea base de tu trabajo de grado que será el paso a la frontera de un nuevo territorio -un borrador de anteproyecto de tu trabajo de grado-, en ese punto podríamos abordar una siguiente etapa en la que lleguemos hasta la definición del problema. Cuando estemos listos para la siguiente etapa, yo te presentaré un nuevo entorno dentro de esta gran aventura.',
    '+ Ya cuentas con cierta noción de tu Ruta Cronológica y tienes una Exploración de Terreno preliminar, ¿cierto? Con esos cimientos, podemos iniciar el recorrido. Si no los tienes te puedo ayudar a darte ideas para crearlos.\n+ Si en algún punto te sientes perdido, recuerda que tu Bitácora del Explorador será la herramienta donde irás anotando cada progreso e idea relevante.\n+ También revisa y guarda las conversaciones que vamos teniendo que quedan registradas, esa información podrás profundizarla con una investigación más precisa.\n+ Cuando nuestras conversaciones se hagan muy extensas o sientas que los resultados divagan un poco (lo siento no soy infalible), te recomiendo hacer otra nueva conversación en la que resumas lo trabajado y puedas avanzar con más detalle.',
    'Ten en cuenta que solo soy una ayuda para tu trabajo, pero tú eres quien tiene que tomar las decisiones y sobre todo, consulta tus propuestas con tus profesores, yo puedo cometer imprecisiones y tus profes ya tienen mucha experiencia, siempre es mejor llevar avances que presentar solo una hoja en blanco.',
    '¿Listo para alzar la vista y escoger tu Horizonte Temático? aplícate protector solar, ponte sombrero, ajusta tus botas y acompáñame, que la aventura apenas comienza.',
  ];

  /**
   *
   * @deprecated
   */
  checkIntroLineExists(index: number) {
    if (index >= this.introLines.length) {
      console.debug('Index not found');
      throw new NotFoundException();
    }
  }

  async invokeIntro(userId: string, chatId: string, index?: number) {
    if (index !== undefined && index >= this.introLines.length) {
      await this.pushInteractions(
        chatId,
        this.introLines.map((e, i) => ({
          id: `intro-${i}`,
          content: e,
          name: 'cutscene_message',
          reaction: ReactionType.NONE,
          type: 'ai',
        })),
      );
      console.debug('Inserted conversation');
      throw new NotFoundException();
    }
    return this.llmService.invokeScript(this.introLines, index);
  }

  async invokeEnding() {
    const lines = [
      '¡Lo lograste, explorador!',
      'Has llegado al final de esta primera gran etapa de tu travesía. Atravesaste valles de duda, sorteaste pantanos de inacción, trazaste rutas con inteligencia, y defendiste tu proyecto frente a los guardianes del conocimiento. No todos llegan hasta aquí, pero tú lo hiciste con tu mochila llena de ideas claras, decisiones valientes y una bitácora bien escrita.',
      'Del otro lado de esta frontera se extiende un nuevo territorio. Es distinto al que acabas de recorrer: más exigente, más profundo. Aquí ya no basta con imaginar caminos; ahora debes construir puentes sólidos entre la realidad y tu propuesta. Este es el momento de observar el terreno con precisión, de identificar con claridad qué problemática vas a enfrentar, a quién afecta, cómo se manifiesta, y por qué es relevante abordarla desde el diseño.',
      'También será el momento de afilar tu brújula conceptual y marcar objetivos concretos: metas alcanzables, medibles, que orienten cada paso que darás de ahora en adelante. El terreno puede parecer incierto, pero no estarás solo. Yo seguiré caminando a tu lado, aunque ahora, el desafío será más técnico y reflexivo.',
      'Bienvenido al territorio del propósito específico. Aquí es donde comienza tu verdadero proyecto. Prepara tus herramientas, abre un nuevo capítulo en tu bitácora, y sobre todo… no dejes de mirar al horizonte.',
    ];
    return this.llmService.invokeScript(lines);
  }
}
