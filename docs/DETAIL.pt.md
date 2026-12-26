# Voice CLI

Fale em vez de digitar: o Voice CLI transcreve o seu microfone para o rascunho do chat com modelos locais do audio.cpp e pode ler o rascunho ou as respostas concluídas do assistente em voz alta com uma voz local de texto para fala.

## Ditar

- Clique em **Ditar com o Voice CLI** (o microfone na barra de ferramentas da caixa de mensagem), fale e clique novamente — ou use o atalho — para parar. A transcrição é inserida no cursor, pronta para revisão: nada é enviado até você pressionar **Enviar**, e a gravação nunca sai do seu computador.
- Cancelar descarta um ditado em andamento; se uma transcrição foi parar no lugar errado, o botão desfazer recupera a última inserção.
- A parada por silêncio opcional encerra um ditado no modo alternado após uma pausa e transcreve cada segmento falado em ordem enquanto você continua gravando.

## Ouvir em voz alta

- **Ouvir o rascunho** lê o que você digitou (ou acabou de ditar) com a voz de leitura selecionada. Cada resposta concluída do assistente também recebe seu próprio botão **Ouvir** ao lado de suas ações.
- Duas configurações opcionais leem automaticamente em voz alta: **Ler a transcrição depois de a inserir** e **Ler automaticamente as respostas do assistente**. Apenas o texto que acabou de terminar é lido — nunca o raciocínio, as chamadas de ferramenta ou respostas antigas às quais você volta ao rolar —, e um novo ditado sempre interrompe qualquer leitura em andamento.

## Atalhos e opções de voz

- **Voice CLI: iniciar ou parar o ditado** e **Voice CLI: desfazer a última transcrição** são editáveis na caixa de diálogo de atalhos de teclado do DSH. O atalho de ditado pode funcionar como alternado ou como pressionar para falar: segure-o enquanto fala e solte para transcrever.
- O botão **Opções de voz** ao lado do microfone troca o modelo de reconhecimento, a voz de leitura e o histórico sem sair da caixa de mensagem.

## Configurações

Abra **Plugins → Voice CLI**: aponte para o programa do audio.cpp e sua pasta de modelos (**Detectar automaticamente** encontra o programa para você), escolha os modelos de reconhecimento e de leitura, baixe modelos do catálogo integrado e defina o modo de ditado, a parada por silêncio, a duração da gravação e o escopo de leitura. Se o audio.cpp estiver faltando, uma instalação guiada pode encarregar uma nova sessão do DSH de configurá-lo para você.

## Requisitos

- O audio.cpp não está incluído: baixe a versão mais recente para Windows, macOS ou Linux em https://github.com/0xShug0/audio.cpp/releases/latest, descompacte todo o arquivo e mantenha suas pastas ao lado do programa.
- Somente modelos de fala GGUF de arquivo único, armazenados na sua pasta de modelos.
- Um microfone e permissão do navegador para usá-lo. Tudo funciona localmente: modelos, transcrição e síntese de voz nunca saem desta máquina.
